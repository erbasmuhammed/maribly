/**
 * Hypothetical "what could happen on an autonomous ship" scenarios for a news item.
 *
 * The scenario type is chosen by fixed rules from the stored extraction and text (never by the AI), so the
 * same item always gets the same scenario. The timeline and the motion are a fixed template; the AI may only
 * narrate it (scenario.functions.ts). Scenarios are illustrations, not findings: they are not counted in
 * statistics, gaps, evaluation or exports.
 */

import { SCENARIOS, SCENARIO_KINDS, type ScenarioKind } from "./scenarioCatalog";
import type { Validated } from "./analysis";
import { scenarioExperience, type Incident, type ScenarioBranch } from "./scenarioExperience";
export { SCENARIOS, SCENARIO_KINDS } from "./scenarioCatalog";
export type { ScenarioKind } from "./scenarioCatalog";

export type ScenarioPick = { kind: ScenarioKind; reasons: string[]; components?: string[] };
export type ScenarioTechnique = {
  id: string; name: string; official_name?: string | null; component_ids?: string[];
  id_valid?: boolean; status?: string; evidence_verified?: boolean;
  evidence_type?: string | undefined;
};

export type ScenarioInput = {
  /** Components with security evidence and components only mentioned. */
  evidence: string[];
  mentioned: string[];
  /** Title, summaries and verified evidence quotes. */
  text: string;
  techniques?: readonly ScenarioTechnique[];
  hasVerifiedCve?: boolean;
};

type ScenarioExtraction = Pick<Validated, "ttps" | "cves" | "direct_components">;
export function scenarioEvidenceQuotes(v: ScenarioExtraction | null | undefined): string[] {
  if (!v) return [];
  const quotes = [...v.direct_components, ...v.cves].filter((x) => x.evidence_verified).map((x) => x.evidence_text.trim());
  for (const t of v.ttps.filter((x) => x.evidence_verified)) quotes.push(...t.evidence_sentences ?? [t.evidence_text]);
  return [...new Set(quotes)].filter(Boolean);
}
/** One selection input for both the reader and the narration endpoint: never select from AI summary alone. */
export function scenarioArticleInput(article: { title: string; summary?: string | null }, related: { evidence: string[]; mentioned: string[] }, v: ScenarioExtraction | null | undefined): ScenarioInput {
  return { ...related, text: [article.title, article.summary, ...scenarioEvidenceQuotes(v)].filter(Boolean).join("\n"),
    techniques: v?.ttps ?? [], hasVerifiedCve: !!v?.cves.some((c) => c.status === "VALID" && c.evidence_verified) };
}

export const GNSS = "1.3.4";
const NAV = "gnss|gps|glonass|galileo|beidou|pnt|satellite navigation|satellite positioning|navigation signals?";
const SPOOF = "spoof\\w*|meaconing";
// Spoofing must be said about satellite navigation (within a short span), so e-mail or AIS spoofing does not count.
const NEAR_RE = new RegExp(`\\b(?:${NAV})\\b[^.\\n]{0,80}?\\b(${SPOOF})\\b|\\b(${SPOOF})\\b[^.\\n]{0,80}?\\b(?:${NAV})\\b|\\bfake (?:gps|gnss) signals?\\b`, "i");

/** GNSS spoofing applies when the text says satellite navigation was (or can be) spoofed. */
function pickGnssScenario(input: ScenarioInput): ScenarioPick | null {
  const m = NEAR_RE.exec(input.text);
  if (!m) return null;
  const reasons = [`the text speaks of GNSS spoofing (“${m[0].trim().slice(0, 90)}”)`];
  const gnssComp = input.evidence.includes(GNSS) ? "linked with security evidence" : input.mentioned.includes(GNSS) ? "mentioned" : null;
  if (gnssComp) reasons.push(`GNSS / GPS Receiver (${GNSS}) is ${gnssComp}`);
  return { kind: "gnss_spoofing", reasons };
}

const KNOWN_COMPONENTS = new Set([
  ...Array.from({ length: 5 }, (_, i) => `1.1.${i + 1}`), ...Array.from({ length: 5 }, (_, i) => `1.2.${i + 1}`),
  ...Array.from({ length: 5 }, (_, i) => `1.3.${i + 1}`), ...Array.from({ length: 7 }, (_, i) => `1.4.${i + 1}`),
  ...Array.from({ length: 8 }, (_, i) => `2.${i + 1}`), ...Array.from({ length: 4 }, (_, i) => `3.${i + 1}`),
]);
/** textOnly: the system words are specific enough (GNSS, AIS, radar) to select from the text alone. Every other
 * family also needs one of its ship parts (or the anchor parts) in the stored mapping, so generic words such as
 * "command injection", "PLC", "defense evasion" or "ARP poisoning" cannot pick a ship scenario by themselves. */
type Rule = { kind: ScenarioKind; system?: string; attack: string; textOnly?: boolean; anchor?: string[] };
const ML_PARTS = ["2.2", "2.7", "2.8"];
const RULES: Rule[] = [
  { kind: "model_extraction", attack: "model (?:theft|stealing|extraction)|extract(?:ing|ion of)? (?:an? |the )?(?:ai |ml )?model|steal\\w* (?:an? |the )?(?:ai |ml )?model", anchor: ["2.2", "2.7"] },
  { kind: "training_data_inference", attack: "membership inference|model inversion|training[- ]data (?:inference|reconstruction|leakage)", anchor: ML_PARTS },
  { kind: "ai_resource_exhaustion", attack: "cost harvesting|(?:ai|model|agent|inference) resource (?:exhaustion|consumption)|denial of (?:ai|ml) service|inference (?:flood\\w*|exhaust\\w*)|unbounded (?:agent |tool )loops?" },
  { kind: "rag_poisoning", system: "rag|retriev\\w*|knowledge[- ]base|vector (?:store|database)|documents?", attack: "poison\\w*|tamper\\w*|corrupt\\w*|malicious (?:content|documents?)" },
  { kind: "agent_memory_poisoning", system: "agent (?:memory|context)|persistent (?:memory|context)|long[- ]term memory", attack: "poison\\w*|tamper\\w*|inject\\w*|corrupt\\w*" },
  { kind: "agent_tool_abuse", system: "ai agents?|agent tools?|tool (?:invocation|permissions?)|mcp", attack: "tool (?:abuse|hijack\\w*|poison\\w*|misuse)|unauthori[sz]ed (?:tool|actions?)|(?:exfiltration|destruction) via (?:ai )?agent tool invocation" },
  { kind: "autonomous_replication", system: "ai|models?|agents?|botnets?", attack: "(?:autonomous(?:ly)?|self)[- ]replicat\\w*|replicat\\w* across|self[- ]propagat\\w*" },
  { kind: "sensor_fusion_tampering", system: "sensor fusion|fusion (?:weights?|logic|parameters?)|track association", attack: "tamper\\w*|manipulat\\w*|poison\\w*|corrupt\\w*|unauthori[sz]ed" },
  { kind: "route_planner_tampering", system: "route plann\\w*|path plann\\w*|planner|cost function|navigation (?:policy|constraints?)", attack: "tamper\\w*|manipulat\\w*|poison\\w*|corrupt\\w*|unauthori[sz]ed" },
  { kind: "situational_awareness_tampering", system: "situational awareness|alarm (?:rules?|thresholds?|suppression)|hazard (?:display|presentation)|navigation display", attack: "tamper\\w*|manipulat\\w*|suppress\\w*|hide|hidden|corrupt\\w*|unauthori[sz]ed" },
  { kind: "collision_avoidance_tampering", system: "collision[- ]avoidance|colregs|passing[- ]distance thresholds?|encounter (?:rules?|classification)", attack: "tamper\\w*|manipulat\\w*|poison\\w*|corrupt\\w*|unauthori[sz]ed" },
  { kind: "time_sync_replay", system: "timestamps?|time (?:sync\\w*|sources?)|clock|time alignment|synchroni[sz]ation", attack: "replay|tamper\\w*|manipulat\\w*|spoof\\w*|delay\\w*" },
  { kind: "communication_spoofing", system: "vhf|uhf|radio|gmdss|channel 16|maritime (?:messages?|broadcasts?)|vessel traffic service", attack: "unauthori[sz]ed (?:messages?|broadcasts?)|forged|spoof\\w*|false (?:instructions?|messages?)|intimidat\\w*" },
  { kind: "control_loss", attack: "loss of control|control authority (?:loss|lost)|lost control authority" },
  { kind: "gnss_jamming", system: NAV, attack: "jamm\\w*|interference|denial|signal (?:loss|block\\w*)", textOnly: true },
  { kind: "ais_spoofing", system: "ais|automatic identification system", attack: "spoof\\w*|replay|ghost (?:ships?|targets?)|falsif\\w*|manipulat\\w*", textOnly: true },
  { kind: "ais_disruption", system: "ais|automatic identification system", attack: "jamm\\w*|denial|disrupt\\w*|block\\w*|deactivat\\w*", textOnly: true },
  { kind: "radar_deception", system: "radar|arpa", attack: "spoof\\w*|decept\\w*|deceiv\\w*|false (?:targets?|returns?|echo\\w*)|manipulat\\w*", textOnly: true },
  { kind: "sensor_disruption", system: "radar|arpa|lidar|sonar|camera|infrared|echo sounder|sensors?", attack: "jamm\\w*|blind\\w*|denial|disrupt\\w*|saturat\\w*" },
  { kind: "sensor_spoofing", system: "lidar|sonar|camera|infrared|gyros?\\w*|compass|echo sounder|speed (?:log|sensor)|weather|sensors?", attack: "spoof\\w*|false (?:data|readings?|measurements?)|falsif\\w*|manipulat\\w*" },
  { kind: "communication_denial", system: "satcom|vsat|satellite communications?|inmarsat|iridium|starlink|vhf|uhf|radio|gmdss|communication(?:s| link)?", attack: "jamm\\w*|denial|disrupt\\w*|block\\w*|outage" },
  { kind: "communication_interception", system: "satcom|vsat|satellite communications?|radio|vhf|communication(?:s| link)?", attack: "intercept\\w*|eavesdrop\\w*|wiretap\\w*" },
  { kind: "remote_control_takeover", system: "remote control|remote operat\\w*|(?:remote|shore) control cent(?:er|re)s?|control cent(?:er|re)s?|human override|remote commands?", attack: "takeover|take over|hijack\\w*|unauthori[sz]ed|spoof\\w*" },
  { kind: "propulsion_tampering", system: "engine|propulsion|propeller|thrust|pitch|plc", attack: "tamper\\w*|compromis\\w*|manipulat\\w*|unauthori[sz]ed|exploitat\\w*|privilege escalation|shutdown" },
  { kind: "steering_tampering", system: "steering|rudder|feedback control", attack: "tamper\\w*|compromis\\w*|manipulat\\w*|unauthori[sz]ed|inject\\w*|hijack\\w*" },
  { kind: "chart_tampering", system: "enc|ecdis|electronic (?:chart|navigation)|charts?", attack: "tamper\\w*|compromis\\w*|manipulat\\w*|falsif\\w*|poison\\w*" },
  { kind: "ml_evasion", system: "machine learning|ml|ai models?|(?:vision|perception|detection|classification|onboard) models?|perception|classifiers?|neural networks?|computer vision|object detect\\w*", attack: "(?<!defen[cs]e )evasion|adversarial (?:examples?|inputs?|attacks?|patch\\w*)|misclassif\\w*", anchor: ML_PARTS },
  { kind: "model_poisoning", system: "models?|training|training data|datasets?|labels?|machine learning|ml|federated", attack: "(?<!(?:arp|dns|cache|seo|bgp|route|routing|llmnr) )poison\\w*", anchor: ML_PARTS },
  { kind: "model_backdoor", system: "models?|neural|machine learning|ml|federated", attack: "backdoor\\w*|trojan\\w*", anchor: ML_PARTS },
  { kind: "prompt_injection", attack: "prompt injection|(?:llm|ai|chatbot|model) jailbreak\\w*|jailbreak\\w* (?:an? |the )?(?:llm|ai|chatbot|model)|agent (?:hijack\\w*|abuse)" },
  { kind: "data_tampering", system: "pipeline|integration|navigation data|operational data|telemetry|vessel traffic|messages?", attack: "tamper\\w*|corrupt\\w*|manipulat\\w*|falsif\\w*|(?<!(?:sql|command|code|os|template|ldap|xml) )inject\\w*|replay" },
  { kind: "ransomware", attack: "ransomware|wiper|destructive malware|data encryption for impact" },
  { kind: "credential_compromise", attack: "credential (?:theft|compromise|dump\\w*)|stolen (?:passwords?|credentials?)|valid accounts|password (?:attack|spray\\w*)|brute force|(?:spear[- ]?)?phishing" },
  { kind: "data_exfiltration", attack: "exfiltrat\\w*|data (?:theft|leak\\w*)|steal\\w* (?:data|secrets)" },
  { kind: "supply_chain_compromise", attack: "supply[- ]chain (?:attack|compromise|incident)s?|software supply[- ]chain|(?:malicious|trojani[sz]ed|compromised|poisoned) (?:updates?|packages?|installers?|librar(?:y|ies)|dependenc(?:y|ies))|compromised (?:vendor|supplier)" },
  { kind: "firmware_tampering", system: "firmware|bootloader|embedded (?:devices?|controllers?|systems?)", attack: "tamper\\w*|modif\\w*|malicious|implant\\w*|backdoor\\w*|unsigned|downgrad\\w*|compromis\\w*|reflash\\w*|overwrit\\w*" },
  { kind: "service_denial", attack: "ddos|distributed denial[- ]of[- ]service|denial[- ]of[- ]service|dos attacks?" },
];
// Patterns are compiled once: the reader computes attack tags for every news card.
const RE_CACHE = new Map<string, RegExp>();
const re = (src: string) => { let r = RE_CACHE.get(src); if (!r) { r = new RegExp(src, "i"); RE_CACHE.set(src, r); } return r; };
const near = (system: string, attack: string, text: string) => re(`\\b(?:${system})\\b[^.\\n]{0,120}?\\b(?:${attack})\\b|\\b(?:${attack})\\b[^.\\n]{0,120}?\\b(?:${system})\\b`).exec(text);
const word = (attack: string) => re(`\\b(?:${attack})\\b`);
const verifiedTechniques = (input: ScenarioInput) => (input.techniques ?? []).filter((t) => t.id_valid === true && t.evidence_verified === true && (!t.status || t.status === "VALID"));

/** Multiple matching attacks remain selectable; unknown techniques still receive a bounded component-focused illustration. */
export function pickScenarios(input: ScenarioInput): ScenarioPick[] {
  const related = [...new Set([...input.evidence, ...input.mentioned])].filter((id) => KNOWN_COMPONENTS.has(id));
  const valid = verifiedTechniques(input);
  const picks: ScenarioPick[] = [];
  const gnss = pickGnssScenario(input);
  if (gnss) picks.push({ ...gnss, components: related.filter((id) => SCENARIOS.gnss_spoofing.components.includes(id)) });
  for (const rule of RULES) {
    if (rule.kind === "model_poisoning" && picks.some((p) => p.kind === "rag_poisoning" || p.kind === "agent_memory_poisoning") && !near("training|datasets?|labels?", "poison\\w*", input.text)) continue;
    const def = SCENARIOS[rule.kind];
    const mapped = def.components.length ? related.filter((id) => def.components.includes(id)) : related;
    const anchored = rule.anchor ? related.filter((id) => rule.anchor!.includes(id)) : mapped;
    const allowed = rule.textOnly || anchored.length > 0;
    const m = !allowed ? null : rule.system ? near(rule.system, rule.attack, input.text) : word(rule.attack).exec(input.text);
    // Catalogue-valid names are not evidence that an article describes the mechanism. Specific families
    // require attack wording in the stored article/verified quotes; technique-only fallbacks below require
    // a security-evidence target, never a component that is merely mentioned in research.
    if (m) picks.push({ kind: rule.kind, components: mapped, reasons: [`the stored text describes ${def.label.toLowerCase()} (“${m[0].trim().slice(0, 90)}”)`, ...(mapped.length ? [`ship component${mapped.length > 1 ? "s" : ""} ${mapped.join(", ")} ${mapped.length > 1 ? "are" : "is"} linked or mentioned`] : [])] });
  }
  // Each remaining valid component/technique pair is covered without guessing a specific exploit or physical outcome.
  for (const t of valid) {
    const targets = (t.component_ids?.length ? t.component_ids : input.evidence).filter((id) => input.evidence.includes(id) && related.includes(id));
    const uncovered = targets.filter((id) => !picks.some((p) => p.components?.includes(id)));
    if (!uncovered.length) continue;
    const techName = t.official_name ?? t.name;
    const kind: ScenarioKind = /loss of control/i.test(techName) ? "control_loss"
      : /unauthori[sz]ed message/i.test(techName) && uncovered.some((id) => SCENARIOS.communication_spoofing.components.includes(id)) ? "communication_spoofing"
      : /denial|disrupt|block|shutdown|restart/i.test(techName) ? "service_denial" : "system_compromise";
    const existing = picks.find((p) => p.kind === kind);
    if (existing) { existing.components = [...new Set([...existing.components ?? [], ...uncovered])]; existing.reasons.push(`verified technique ${t.id} targets ${uncovered.join(", ")}`); }
    else picks.push({ kind, components: uncovered, reasons: [`verified technique ${t.id} targets ${uncovered.join(", ")}`] });
  }
  // Every part with security evidence gets at least the component-focused illustration, so no attack item is
  // left without a scenario (threatComponents already requires a valid technique or a CVE with a vulnerability label).
  const leftover = input.evidence.filter((id) => related.includes(id) && !picks.some((p) => p.components?.includes(id)));
  if (leftover.length && !input.hasVerifiedCve) {
    const existing = picks.find((p) => p.kind === "system_compromise");
    const why = `the stored analysis has security evidence on ship component${leftover.length > 1 ? "s" : ""} ${leftover.join(", ")}`;
    if (existing) { existing.components = [...new Set([...existing.components ?? [], ...leftover])]; existing.reasons.push(why); }
    else picks.push({ kind: "system_compromise", components: leftover, reasons: [why] });
  }
  if (input.hasVerifiedCve) {
    const uncovered = input.evidence.filter((id) => related.includes(id) && !picks.some((p) => p.components?.includes(id)));
    if (uncovered.length) {
      const existing = picks.find((p) => p.kind === "system_compromise");
      if (existing) existing.components = [...new Set([...existing.components ?? [], ...uncovered])];
      else picks.push({ kind: "system_compromise", components: uncovered, reasons: [`a verified CVE is linked to ship component${uncovered.length > 1 ? "s" : ""} ${uncovered.join(", ")}`] });
    }
  }
  return picks;
}
/** Backwards-compatible default: GNSS retains first priority when multiple scenarios apply. */
export function pickScenario(input: ScenarioInput): ScenarioPick | null { return pickScenarios(input)[0] ?? null; }

export function scenarioDefinition(kind: ScenarioKind) { return SCENARIOS[kind]; }
export const isScenarioKind = (kind: string): kind is ScenarioKind => SCENARIO_KINDS.includes(kind as ScenarioKind);

// ---------- GNSS spoofing: fixed motion model ----------
// Own ship sails east on a planned track at 6 m/s (≈11.7 kn). From minute 2 a spoofer drags the reported
// position north; track control keeps the *reported* position on the line, so the real ship drifts south by
// the same amount. A vessel coming the other way is 700 m south of the planned track: on the screen the
// passing distance stays 700 m, in reality it closes to zero at minute 14.
export const GNSS_SCENARIO = { duration: 840, onset: 120, ownSpeed: 6, otherSpeed: 5, offset: 700, impactRadius: 45 } as const;

const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/** Positions in metres (x east, y north) at time t seconds. */
export function gnssState(t: number) {
  const S = GNSS_SCENARIO;
  const tt = Math.max(0, Math.min(S.duration, t));
  const drift = S.offset * smooth((tt - S.onset) / (S.duration - S.onset));
  const own = { x: S.ownSpeed * tt, y: -drift };
  const shown = { x: own.x, y: 0 };
  const other = { x: S.ownSpeed * S.duration + S.otherSpeed * (S.duration - tt), y: -S.offset };
  // Heading error from the lateral drift rate (numerical derivative).
  const d2 = S.offset * smooth((tt + 1 - S.onset) / (S.duration - S.onset));
  const headingError = (Math.atan2(d2 - drift, S.ownSpeed) * 180) / Math.PI;
  const range = Math.hypot(other.x - own.x, other.y - own.y);
  return {
    t: tt, own, shown, other, drift, headingError,
    /** Closest point of approach the system believes (reported own position vs AIS target). */
    cpaShown: S.offset,
    /** Real closest approach if nothing changes from now (straight-line extrapolation). */
    cpaTrue: cpaTrue(tt),
    range,
    impact: tt >= S.duration - 0.5 || range <= S.impactRadius,
  };
}

function cpaTrue(t: number): number {
  const S = GNSS_SCENARIO;
  const a = gnssStateRaw(t), b = gnssStateRaw(Math.min(S.duration, t + 1));
  const rvx = (b.other.x - b.own.x) - (a.other.x - a.own.x), rvy = (b.other.y - b.own.y) - (a.other.y - a.own.y);
  const rx = a.other.x - a.own.x, ry = a.other.y - a.own.y;
  const v2 = rvx * rvx + rvy * rvy;
  const tc = v2 > 0 ? Math.max(0, -(rx * rvx + ry * rvy) / v2) : 0;
  return Math.hypot(rx + rvx * tc, ry + rvy * tc);
}
function gnssStateRaw(t: number) {
  const S = GNSS_SCENARIO;
  const drift = S.offset * smooth((t - S.onset) / (S.duration - S.onset));
  return { own: { x: S.ownSpeed * t, y: -drift }, other: { x: S.ownSpeed * S.duration + S.otherSpeed * (S.duration - t), y: -S.offset } };
}

export type ScenarioStep = { at: number; title: string; detail: string; components: string[] };

/** The fixed GNSS spoofing timeline (seconds), naming the architecture components involved. */
export function gnssSteps(name: (id: string) => string): ScenarioStep[] {
  const n = (id: string) => { const v = name(id); return v && v !== id ? `${v} (${id})` : id; };
  return [
    { at: 0, title: "Normal transit", detail: `The ship follows its planned track. ${n("1.3.4")} and ${n("1.3.1")} agree with the other sensors.`, components: ["1.3.4", "1.3.1"] },
    { at: 120, title: "Spoofed signal takes over", detail: `A stronger fake satellite signal overpowers the real one and ${n("1.3.4")} locks on to it. Nothing looks wrong yet.`, components: ["1.3.4"] },
    { at: 240, title: "Reported position is dragged", detail: `The fake position is pulled slowly north. ${n("1.3.1")} accepts it, so ${n("3.2")} sees a growing cross-track error.`, components: ["1.3.1", "3.2"] },
    { at: 360, title: "The ship “corrects” itself off course", detail: `${n("2.3")} steers through ${n("1.2.5")} to bring the reported position back on the line. The real ship now drifts south.`, components: ["2.3", "1.2.5"] },
    { at: 540, title: "Collision avoidance is misled", detail: `${n("3.4")} computes the passing distance from the AIS target and the false own position: 700 m, safe. The radar picture disagrees, but the fused picture trusts GNSS.`, components: ["3.4", "1.3.2", "1.3.3"] },
    { at: 720, title: "Real passing distance under the limit", detail: "In reality the two ships are on a collision course. No alarm is raised because every number on the screen still looks normal.", components: ["3.4"] },
    { at: 840, title: "Worst case: collision", detail: `Without a cross-check the ships collide. A position check against ${n("1.4.1")} and ${n("1.4.7")} (dead reckoning), or a radar-based passing distance, would have raised the alarm minutes earlier.`, components: ["1.4.1", "1.4.7"] },
  ];
}

export const GNSS_MITIGATIONS = [
  "Monitor GNSS integrity: multi-constellation and multi-frequency receivers, signal-strength and clock-jump checks.",
  "Compare the GNSS position with dead reckoning from the gyro compass and speed log; alarm on divergence.",
  "Compute collision-avoidance passing distances from radar (relative motion) as well as AIS, and alarm when they disagree.",
  "Alert the remote control centre and hand over to a human operator when position sources disagree.",
];

export type ScenarioReadout = { label: string; value: string; warn?: boolean; hint?: string };
export type ReplayState = ReturnType<typeof gnssState> & {
  progress: number; worstCase: boolean; showOwnGhost: boolean; showTargetGhost: boolean;
  targetShown: { x: number; y: number }; status: string; readouts: ScenarioReadout[];
  incident?: Incident | undefined; incidentProgress: number; branch: ScenarioBranch;
};

function replayRaw(kind: ScenarioKind, t: number) {
  const def = SCENARIOS[kind];
  const tt = Math.max(0, Math.min(def.duration, Number.isFinite(t) ? t : 0));
  const onset = Math.round(def.duration * scenarioExperience(kind).timing[0]);
  const p = smooth((tt - onset) / (def.duration - onset));
  // Explicit mechanisms replace the former shared "turn 700 m into the same ship" animation.
  const drift = kind === "steering_tampering" ? 410 * p * p
    : kind === "remote_control_takeover" ? 320 * smooth(Math.min(1, p * 1.4))
    : kind === "sensor_spoofing" ? 220 * p
    : kind === "ais_spoofing" ? -230 * Math.sin(Math.PI * p)
    : kind === "radar_deception" ? 280 * Math.sin(Math.PI * p * 0.8) : 0;
  // Only an explicit loss of propulsion or an assumed local degraded/lost-link procedure slows the ship.
  const elapsed = Math.max(0, tt - onset), span = def.duration - onset;
  const slowing = ["propulsion_tampering", "gnss_jamming", "ais_disruption", "sensor_disruption", "communication_denial"].includes(kind);
  const loss = kind === "propulsion_tampering" ? 0.9 : 0.55;
  const lostDistance = slowing ? 6 * loss * elapsed * elapsed / (2 * span) : 0;
  return { t: tt, started: tt >= onset, p, drift, own: { x: 6 * tt - lostDistance, y: -drift }, other: { x: 6 * def.duration + 5 * (def.duration - tt), y: -GNSS_SCENARIO.offset } };
}

/** Shared replay contract: each family has different effects and readouts, with GNSS motion unchanged. */
function directState(kind: ScenarioKind, t: number): ReplayState {
  const def = SCENARIOS[kind];
  if (kind === "gnss_spoofing") {
    const s = gnssState(Number.isFinite(t) ? t : 0);
    return { ...s, progress: smooth((s.t - def.onset) / (def.duration - def.onset)), worstCase: s.t >= def.duration,
      showOwnGhost: s.drift > 25, showTargetGhost: false, targetShown: s.other, status: s.impact ? "Collision" : s.drift > 25 ? "Position integrity lost" : s.t >= def.onset ? "Spoofed signal takes over" : "Normal transit", incident: s.impact ? "collision" : undefined, incidentProgress: s.impact ? 1 : 0, branch: "direct",
      readouts: [{ label: "Off planned track", value: `${Math.round(s.drift)} m`, warn: s.drift > 100 }, { label: "Heading error", value: `${s.headingError.toFixed(1)}°`, warn: s.headingError > 3 }, { label: "Passing distance on screen", value: `${s.cpaShown} m`, hint: "From the spoofed own position and the other ship's AIS report." }, { label: "Real passing distance", value: `${Math.round(s.cpaTrue)} m`, warn: s.cpaTrue < 300, hint: "Straight-line extrapolation of both real tracks." }] };
  }
  const a = replayRaw(kind, t), b = replayRaw(kind, Math.min(def.duration, a.t + 1));
  const headingError = Math.atan2(b.drift - a.drift, Math.max(0.001, b.own.x - a.own.x)) * 180 / Math.PI;
  const rx = a.other.x - a.own.x, ry = a.other.y - a.own.y;
  const vx = (b.other.x - b.own.x) - rx, vy = (b.other.y - b.own.y) - ry;
  const vv = vx * vx + vy * vy, tc = vv > 0 ? Math.max(0, -(rx * vx + ry * vy) / vv) : 0;
  const cpa = Math.hypot(rx + vx * tc, ry + vy * tc);
  const degraded = a.started, worstCase = a.t >= def.duration;
  const level = Math.round(a.p * 100);
  const status = !degraded ? "Normal operation" : def.effect?.status ?? (def.mode === "confidentiality" ? "Data disclosure" : def.mode === "link" ? "Link unavailable" : def.mode === "blind" ? "Observations unavailable" : def.mode === "stop" ? "Service degraded" : def.mode === "model" ? "Untrusted model output" : "Integrity lost");
  const first: ScenarioReadout = def.effect ? { label: def.effect.label, value: degraded ? def.effect.affected : def.effect.normal, warn: degraded }
    : def.mode === "confidentiality" ? { label: "Illustrated disclosure", value: `${level}%`, warn: degraded }
    : def.mode === "link" ? { label: "Illustrated link loss", value: `${level}%`, warn: degraded }
    : def.mode === "blind" ? { label: "Illustrated input availability", value: `${100 - level}%`, warn: level > 20 }
    : def.mode === "stop" ? { label: "Illustrated service availability", value: `${100 - level}%`, warn: level > 20 }
    : def.mode === "model" ? { label: "Model output", value: degraded ? "Untrusted" : "Normal", warn: degraded }
    : { label: "System integrity", value: degraded ? "Compromised" : "Normal", warn: degraded };
  const readouts: ScenarioReadout[] = [first,
    { label: "Off planned track", value: `${Math.round(Math.abs(a.drift))} m`, warn: Math.abs(a.drift) > 100 },
    ["propulsion_tampering", "gnss_jamming", "ais_disruption", "sensor_disruption", "communication_denial"].includes(kind) ? { label: "Illustrated vessel speed", value: `${(a.t < def.duration ? b.own.x - a.own.x : a.own.x - replayRaw(kind, a.t - 1).own.x).toFixed(1)} m/s`, warn: degraded }
      : { label: "Affected service", value: status, warn: degraded },
    { label: "Independent check", value: degraded ? "Required" : "Ready", warn: degraded, hint: "The direct effect does not establish that downstream safeguards failed." }];
  return { t: a.t, own: a.own, shown: a.own, other: a.other, drift: a.drift, headingError, cpaShown: GNSS_SCENARIO.offset, cpaTrue: cpa,
    range: Math.hypot(rx, ry), impact: false, incidentProgress: 0, branch: "direct",
    progress: a.p, worstCase, showOwnGhost: false, showTargetGhost: def.mode === "target" && degraded,
    targetShown: { x: a.other.x + 400 * a.p, y: a.other.y + 900 * a.p }, status, readouts };
}

/** Explicit additional-failure branch. Contact is at 90% of the replay, followed by a stationary
 * aftermath. Confidentiality-only mechanisms have no physical branch to accidentally enable. */
export function scenarioState(kind: ScenarioKind, t: number, branch: ScenarioBranch = "direct"): ReplayState {
  const base = directState(kind, t), e = scenarioExperience(kind).escalation;
  if (branch !== "escalation" || !e) return base;
  const def = SCENARIOS[kind], contactAt = def.duration * 0.9;
  const path = (time: number) => {
    const u = Math.min(time / contactAt, 1);
    const turnStart = kind === "collision_avoidance_tampering" ? 0.52 : kind === "radar_deception" ? 0.44 : kind === "remote_control_takeover" ? 0.22 : 0.3;
    const turn = smooth((u - turnStart) / (1 - turnStart));
    const missedTarget = kind === "ml_evasion" || kind === "model_backdoor";
    const noObservation = kind === "ais_disruption" || kind === "sensor_disruption";
    const doubleTurn = kind === "ais_spoofing" ? Math.sin(Math.PI * turn) * 190 : 0;
    const offset = kind === "collision_avoidance_tampering" ? 420 : kind === "radar_deception" ? 550 : 700;
    const y = e.incident === "grounding" ? kind === "control_loss" ? 0 : kind === "propulsion_tampering" ? 560 * turn * turn : 560 * turn
      : e.incident === "collision" ? missedTarget ? 0 : -offset * turn + doubleTurn
      : e.incident === "near_miss" ? noObservation ? 0 : -480 * turn : 0;
    // A stopped mission has a finite braking distance; it never reverses or teleports.
    const x = e.incident === "stop" ? 6 * contactAt * (u - u * u / 2)
      : kind === "propulsion_tampering" ? 6 * contactAt * (u - 0.4 * u * u) : 6 * contactAt * u;
    return { own: { x, y }, other: { x: 6 * contactAt + 5 * contactAt * (1 - u), y: missedTarget ? 0 : noObservation ? -220 : -offset } };
  };
  const a = path(base.t), prev = path(Math.max(0, base.t - 1));
  const phase = smooth((base.t - contactAt * 0.3) / (contactAt * 0.7));
  const contact = base.t >= contactAt;
  const incident = contact ? e.incident : undefined;
  const range = Math.hypot(a.other.x - a.own.x, a.other.y - a.own.y);
  const title = incident === "collision" ? "Collision" : incident === "grounding" ? "Grounding" : incident === "near_miss" ? "Unsafe close encounter" : incident === "stop" ? "Mission suspended" : phase > 0 ? "Unsafe action executing" : base.status;
  const drift = kind === "control_loss" ? 560 * phase : Math.abs(a.own.y);
  return { ...base, ...a, shown: a.own, drift, headingError: Math.atan2(prev.own.y - a.own.y, Math.max(0.001, a.own.x - prev.own.x)) * 180 / Math.PI,
    branch, range, cpaTrue: range, cpaShown: 700, impact: contact && (incident === "collision" || incident === "grounding"), incident,
    showOwnGhost: false, targetShown: { x: a.other.x + 400 * phase, y: a.other.y + 900 * phase },
    incidentProgress: contact ? (base.t - contactAt) / (def.duration - contactAt) : 0,
    status: title, readouts: [
      { label: "Physical outcome", value: title, warn: phase > 0 },
      { label: "Off planned track", value: `${Math.round(drift)} m`, warn: drift > 100 },
      e.incident === "grounding" ? { label: "Channel boundary", value: contact ? "Shoal contact" : phase > 0.6 ? "Outside safe channel" : "Inside safe channel", warn: phase > 0.6 }
        : e.incident === "stop" ? { label: "Illustrated vessel speed", value: `${Math.max(0, a.own.x - prev.own.x).toFixed(1)} m/s`, warn: contact }
        : { label: "Real vessel separation", value: `${Math.round(range)} m`, warn: range < 300 },
      { label: "Independent check", value: "Assumed ineffective", warn: true, hint: e.condition },
    ] };
}

/** Expand component names only at display time; persisted AI narration cannot change the template. */
export function scenarioSteps(kind: ScenarioKind, name: (id: string) => string, components: string[] = [], branch: ScenarioBranch = "direct"): ScenarioStep[] {
  const experience = scenarioExperience(kind);
  if (branch === "escalation" && experience.escalation) {
    const def = SCENARIOS[kind], e = experience.escalation;
    const start = scenarioSteps(kind, name, components).slice(0, 3);
    return [...start,
      { at: Math.round(def.duration * 0.6), title: "Unsafe action reaches the vessel", detail: e.condition, components },
      { at: Math.round(def.duration * 0.9), title: e.incident === "collision" ? "Collision" : e.incident === "grounding" ? "Grounding" : e.incident === "near_miss" ? "Unsafe close encounter" : "Mission suspended", detail: e.outcome, components },
      { at: def.duration, title: "End of illustrated branch", detail: e.outcome + " " + e.condition, components },
    ];
  }
  if (kind === "gnss_spoofing") return gnssSteps(name);
  const def = SCENARIOS[kind];
  const parts = components.length ? components : def.components;
  // Before component names are known, name(id) returns the id itself: show it once, not as "1.3.2 (1.3.2)".
  const label = (id: string) => { const n = name(id); return n && n !== id ? `${n} (${id})` : id; };
  const expand = (s: string) => s.replace(/\[([\d.]+)\]/g, (_, id: string) => label(id));
  const idsIn = (s: string) => [...new Set([...s.matchAll(/\[([\d.]+)\]/g)].map((m) => m[1]!).concat(parts))];
  const step = (at: number, title: string, detail: string): ScenarioStep => ({ at, title, detail: expand(detail), components: idsIn(detail) });
  const affected = parts.map(label).join(", ") || "the affected shipboard system";
  return [step(0, "Normal operation", `The reference workflow uses ${lowerFirst(experience.source)} and ${lowerFirst(experience.decision)}. The scenario concerns ${affected}.`),
      ...def.beats.map(([title, detail], i) => step(Math.round(def.duration * scenarioExperience(kind).timing[i]!), title, detail)),
    step(def.duration, `Direct result: ${experience.output}`, def.outcome)];
}

/** Lower-case a leading capital for mid-sentence use, keeping acronyms such as AIS or GNSS. */
const lowerFirst = (s: string) => (/^[A-Z][a-z]/.test(s) ? s[0]!.toLowerCase() + s.slice(1) : s);
const norm = (s: string) => s.toLowerCase().replace(/[“”"']/g, "").replace(/\s+/g, " ").trim();
/** Models like to start a step with its title ("Normal transit: …"); the title is shown already. */
export function stripStepTitle(text: string, title?: string): string {
  const m = /^([^:]{3,80}):\s+/.exec(text);
  return m && title && norm(m[1]!) === norm(title) ? text.slice(m[0].length) : text;
}

export const fmtClock = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
