import { memoBySnapshot } from "./memo";
import { isSectorTrend } from "./readerSignals";
// Derived views over the analysed news (FeedCard) for the Incidents, Threat actors, Vulnerabilities, Trends,
// Compliance, Brief and My ship pages. Pure functions of stored data: no AI call, nothing invented.
import { threatComponents, type Validated } from "./analysis";
import { newsKind, type NewsKind } from "./newsKind";
import type { FeedCard } from "./useFeed";
import { isPaperSource, isUnverifiedClaim } from "./feedViews";
import { groupStories } from "./stories";
import { storyDoc } from "./storyCards";
import { hasVesselSubject, topicTerms } from "./topicFilter";
import { isNonEventHeadline } from "./incidentMap";

const DAY = 86400e3;
/** Analysed items still counted: duplicates and items later judged not relevant (their analyses are kept) are left out. */
export const analysed = (cards: FeedCard[]) => cards.filter((c) => c.ext && c.item.status !== "duplicate" && c.item.status !== "not_relevant");
const v = (c: FeedCard) => c.ext!.validated as Validated;
export const kindOf = (c: FeedCard): NewsKind => (c.ext ? isSectorTrend(c.item.title) ? "security" : newsKind(v(c)) : "pending");
export const threatParts = (c: FeedCard) => (c.ext ? [...threatComponents(v(c))] : []);
/** Ship parts shown next to an actor or a CVE: parts with security evidence that the article names with at least 60%
 * confidence (the threshold used for gaps and the evaluation). A part the article only mentions, or names with low
 * confidence, is not listed: that is how a generic OpenSSH or curl CVE ended up under "Engine Control Mechanism". */
export const confidentThreatParts = (c: FeedCard) => threatParts(c).filter((id) => (c.direct.find((d) => d.id === id)?.confidence ?? 0) >= 0.6);
const byDate = (a: FeedCard, b: FeedCard) => b.date.localeCompare(a.date);

/* ---------- Threat actors & malware ---------- */
export type Entity = { key: string; name: string; type: "actor" | "malware"; country: boolean; items: FeedCard[]; techniques: Map<string, { id: string; name: string; n: number }>; parts: Map<string, number>; first: string; last: string };
/** A name, not a phrase: long extracted strings ("Frontier AI models Booz Allen test") are left out. */
export const isEntityName = (x: string) => x.trim().length >= 2 && x.length <= 40 && x.trim().split(/\s+/).length <= 4 && !NOT_AN_ACTOR.test(x) && !GENERIC_TOOL.test(x.trim());
/** A category, not a name: "ransomware", "malware" or "a backdoor" said about an attack. */
const GENERIC_TOOL = /^(the |a |an )?(malware|ransomware|ransomware (gang|group|operators?)|trojan|backdoor|botnet|wiper|spyware|infostealer|stealer|rootkit|worm|virus|loader|exploit|phishing( kit)?|unknown malware)s?$/i;
/** A state the article attributes the attack to. Shown as a country, not as a named group. */
const COUNTRY = /^(russia|russian federation|iran|china|north korea|dprk|belarus|israel|ukraine|united states|usa|us)$/i;
/** Same name written with other spacing or case ("space bears", "SpaceBears") is one entry. */
const entityKey = (s: string) => norm(s).replace(/ /g, "");
/** The article's own spelling when it has capitals; an all-lowercase name gets capitalised words. */
const displayName = (s: string) => (/[A-Z]/.test(s) ? s.trim() : s.trim().replace(/\b[a-z]/g, (c) => c.toUpperCase()));
/** The extraction sometimes lists the researchers who found something, or a generic role, as an "actor". */
const NOT_AN_ACTOR = /research(er|ers)?\b|\bvendor\b|\battackers?\b|\bhackers?\b$|unknown|unidentified|unattributed|\bagents?\b|artificial intelligence|\bAI\b|security team|team ?82|\bthreat actors?\b$|^advanced persistent threats?$|\bCTF\b|\benvironment\b/i;
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
export function entities(cards: FeedCard[]): Entity[] {
  const m = new Map<string, Entity>(), spelled = new Set<string>();
  for (const c of analysed(cards)) {
    const named: [string, Entity["type"]][] = [...c.actors.map((n) => [n, "actor"] as [string, Entity["type"]]), ...c.malware.map((n) => [n, "malware"] as [string, Entity["type"]])];
    for (const [raw, type] of named) {
      if (!isEntityName(raw)) continue;
      const key = `${type}:${entityKey(raw)}`;
      const e: Entity = m.get(key) ?? { key, name: displayName(raw), type, country: type === "actor" && COUNTRY.test(raw.trim()), items: [], techniques: new Map(), parts: new Map(), first: c.date, last: c.date };
      // The article's own capitalised spelling wins over a lowercase one that was capitalised here.
      if (!spelled.has(key) && /[A-Z]/.test(raw)) { e.name = raw.trim(); spelled.add(key); }
      if (e.items.includes(c)) continue;
      e.items.push(c);
      for (const t of c.ttps) { const k = `${t.framework}|${t.id}`; const x = e.techniques.get(k) ?? { id: t.id, name: t.name, n: 0 }; x.n++; e.techniques.set(k, x); }
      for (const p of confidentThreatParts(c)) e.parts.set(p, (e.parts.get(p) ?? 0) + 1);
      if (c.date < e.first) e.first = c.date;
      if (c.date > e.last) e.last = c.date;
      m.set(key, e);
    }
  }
  return [...m.values()].map((e) => ({ ...e, items: e.items.sort(byDate) })).sort((a, b) => b.items.length - a.items.length || b.last.localeCompare(a.last));
}

/* ---------- Vulnerabilities ---------- */
export type Vuln = { id: string; items: FeedCard[]; kev: boolean; description: string | null; parts: Set<string>; last: string };
export function vulnerabilities(cards: FeedCard[]): Vuln[] {
  const m = new Map<string, Vuln>();
  for (const c of analysed(cards)) {
    for (const cve of v(c).cves) {
      if (cve.status !== "VALID") continue;
      const id = cve.id.toUpperCase();
      const x: Vuln = m.get(id) ?? { id, items: [], kev: false, description: cve.nvd_description ?? null, parts: new Set<string>(), last: c.date };
      if (!x.items.includes(c)) x.items.push(c);
      x.kev ||= c.kev.includes(id);
      x.description ??= cve.nvd_description ?? null;
      for (const p of confidentThreatParts(c)) x.parts.add(p);
      if (c.date > x.last) x.last = c.date;
      m.set(id, x);
    }
  }
  return [...m.values()].map((x) => ({ ...x, items: x.items.sort(byDate) })).sort((a, b) => Number(b.kev) - Number(a.kev) || b.last.localeCompare(a.last));
}

/* ---------- Incidents ---------- */
/** `shore`: the event hit a maritime organisation's company or port IT on shore, not a ship's systems. */
export type Incident = { key: string; lead: FeedCard; items: FeedCard[]; sources: string[]; parts: string[]; techniques: string[]; first: string; last: string; shore: boolean };
/** Observed attacks grouped into incidents: items the pipeline already marked as the same story (also reported by), and
 * observed-attack reports of the same story by the rules in stories.ts (titles sharing most words within 10 days, or
 * different outlets naming the same organisation within 4 days). The grouping is shown, not hidden. */
export function reportedIncident(c: FeedCard): boolean {
  if (kindOf(c) !== "observed_attack" || isPaperSource(c.source) || isUnverifiedClaim(c) || isNonEventHeadline(c.item.title)) return false;
  if (c.item.triage_criterion === "technology") return false;
  const text = `${c.item.title}\n${c.item.summary ?? ""}`;
  const terms = topicTerms(text);
  if (!c.item.screenedForReader && (!terms.maritime.length || !terms.cyber.length)) return false;
  return c.item.triage_criterion === "shore" || (c.item.vesselSubject ?? hasVesselSubject(text));
}

export function incidents(cards: FeedCard[]): Incident[] {
  // Research papers describe studies, not events, so they are not incidents even when they report an attack.
  // A ransomware group's own leak-site claim is unverified, so it is listed apart (unverifiedClaims), not here.
  // Product, event and business headlines are not incidents even when the analysis read an attack into them.
  const pool = analysed(cards).filter(reportedIncident).sort(byDate);
  const groups = groupStories(pool, (c) => storyDoc(c, true)).map((s) => s.items);
  return groups.map((items) => {
    const lead = [...items].sort((a, b) => (b.item.also_reported_by?.length ?? 0) - (a.item.also_reported_by?.length ?? 0) || b.priority - a.priority)[0]!;
    const sources = [...new Set(items.flatMap((c) => [c.source?.name ?? "Source", ...(c.item.also_reported_by ?? [])]))];
    const dates = items.map((c) => c.date).sort();
    return { key: lead.item.id, lead, items: items.sort(byDate), sources, parts: [...new Set(items.flatMap(threatParts))], techniques: [...new Set(items.flatMap((c) => c.ttps.map((t) => t.id)))], first: dates[0]!, last: dates[dates.length - 1]!,
      shore: items.every((c) => c.item.triage_criterion === "shore") };
  }).sort((a, b) => b.last.localeCompare(a.last));
}

/** Ransomware groups' leak-site claims against maritime organisations that passed triage: shown apart, as claims. */
export function unverifiedClaims(cards: FeedCard[]): FeedCard[] {
  return cards.filter((c) => isUnverifiedClaim(c) && ["relevant", "extracting", "done", "failed"].includes(c.item.status)).sort(byDate);
}

/* ---------- Trends ---------- */
export type TrendRow = { key: string; label: string; sub?: string; weeks: number[]; total: number; recent: number; before: number; change: number };
/** Weekly counts (oldest first) over the last `weeks` weeks; "rising" compares the last 2 weeks with the 4 before them. */
export function trends(cards: FeedCard[], weeks = 8, now = Date.now()) {
  const wk = (d: string) => Math.floor((now - Date.parse(d)) / (7 * DAY));
  const tech = new Map<string, TrendRow>(), parts = new Map<string, TrendRow>();
  const bump = (m: Map<string, TrendRow>, key: string, label: string, sub: string | undefined, w: number) => {
    const r = m.get(key) ?? { key, label, ...(sub ? { sub } : {}), weeks: Array(weeks).fill(0), total: 0, recent: 0, before: 0, change: 0 };
    r.weeks[weeks - 1 - w]!++; r.total++; m.set(key, r);
  };
  for (const c of analysed(cards)) {
    const w = wk(c.date);
    if (w < 0 || w >= weeks) continue;
    const k = kindOf(c);
    if (k !== "observed_attack" && k !== "vulnerability" && k !== "security") continue;
    for (const t of new Map(c.ttps.map((t) => [`${t.framework}|${t.id}`, t])).values()) bump(tech, `${t.framework}|${t.id}`, t.name, t.id, w);
    for (const p of threatParts(c)) bump(parts, p, c.direct.find((d) => d.id === p)?.name ?? p, p, w);
  }
  const finish = (m: Map<string, TrendRow>) => [...m.values()].map((r) => {
    const recent = r.weeks.slice(-2).reduce((a, b) => a + b, 0), before = r.weeks.slice(-6, -2).reduce((a, b) => a + b, 0);
    return { ...r, recent, before, change: recent / 2 - before / 4 };
  }).sort((a, b) => b.change - a.change || b.total - a.total);
  return { techniques: finish(tech), parts: finish(parts) };
}

/* ---------- Compliance (indicative) ---------- */
// IEC 62443-3-3 foundational requirements, which IACS UR E27 draws on for system security requirements, and the five
// functional elements IACS UR E26 is organised around. The mapping is by ATT&CK tactic and only indicates which
// control area a reported technique touches; it is not a statement about any requirement clause.
export const FRS = [
  { id: "FR1", name: "Identification and authentication control" },
  { id: "FR2", name: "Use control" },
  { id: "FR3", name: "System integrity" },
  { id: "FR4", name: "Data confidentiality" },
  { id: "FR5", name: "Restricted data flow" },
  { id: "FR6", name: "Timely response to events" },
  { id: "FR7", name: "Resource availability" },
] as const;
export const E26 = ["Identify", "Protect", "Detect", "Respond", "Recover"] as const;
const TACTIC_FR: Record<string, string[]> = {
  "initial-access": ["FR1", "FR5"], "credential-access": ["FR1"], "privilege-escalation": ["FR2"], "persistence": ["FR2", "FR3"],
  "lateral-movement": ["FR1", "FR5"], "execution": ["FR2", "FR3"], "defense-evasion": ["FR3", "FR6"], "evasion": ["FR3", "FR6"],
  "discovery": ["FR5"], "collection": ["FR4"], "exfiltration": ["FR4", "FR5"], "command-and-control": ["FR5"],
  "impair-process-control": ["FR3"], "inhibit-response-function": ["FR3", "FR6"], "impact": ["FR7"],
  "reconnaissance": ["FR5"], "resource-development": ["FR1"],
  // ATLAS tactics
  "ml-model-access": ["FR2"], "ml-attack-staging": ["FR3"],
};
const TACTIC_E26: Record<string, (typeof E26)[number][]> = {
  "reconnaissance": ["Identify"], "resource-development": ["Identify"], "discovery": ["Identify", "Detect"],
  "initial-access": ["Protect"], "credential-access": ["Protect"], "privilege-escalation": ["Protect"], "persistence": ["Protect", "Detect"],
  "lateral-movement": ["Protect", "Detect"], "execution": ["Protect"], "defense-evasion": ["Detect"], "evasion": ["Detect"],
  "collection": ["Protect"], "exfiltration": ["Protect", "Detect"], "command-and-control": ["Detect"],
  "impair-process-control": ["Detect", "Respond"], "inhibit-response-function": ["Respond", "Recover"], "impact": ["Respond", "Recover"],
};
const tacticKey = (t: string) => t.toLowerCase().trim().replace(/\s+/g, "-");
export type ComplianceCell = { items: FeedCard[]; techniques: Map<string, string> };
export function compliance(cards: FeedCard[], sinceDays = 90, now = Date.now()) {
  const fr = new Map<string, ComplianceCell>(FRS.map((f) => [f.id, { items: [], techniques: new Map() }]));
  const e26 = new Map<string, ComplianceCell>(E26.map((e) => [e, { items: [], techniques: new Map() }]));
  const add = (cell: ComplianceCell | undefined, c: FeedCard, id: string, name: string) => { if (!cell) return; if (!cell.items.includes(c)) cell.items.push(c); cell.techniques.set(id, name); };
  for (const c of analysed(cards)) {
    if (now - Date.parse(c.date) > sinceDays * DAY) continue;
    const k = kindOf(c);
    if (k !== "observed_attack" && k !== "vulnerability") continue;
    for (const t of v(c).ttps) {
      if (t.id_valid === false || (t.status && t.status !== "VALID")) continue;
      for (const tac of (t.official_tactics ?? []).map(tacticKey)) {
        for (const f of TACTIC_FR[tac] ?? []) add(fr.get(f), c, t.id, t.official_name ?? t.name);
        for (const e of TACTIC_E26[tac] ?? []) add(e26.get(e), c, t.id, t.official_name ?? t.name);
      }
    }
    // Every reported attack or vulnerability is something to be detected and responded to.
    const fr6 = fr.get("FR6")!;
    if (!fr6.items.includes(c)) fr6.items.push(c);
  }
  return { fr, e26 };
}

/* ---------- My ship (equipment) ---------- */
export type Equipment = { id: string; component_id: string; vendor: string; product: string; version?: string; notes?: string };
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** News that names a vendor+product (or a distinctive product name) of the listed equipment, whole words only. */
export function equipmentMatches(eq: Equipment, cards: FeedCard[]): FeedCard[] {
  const product = eq.product.trim(), vendor = eq.vendor.trim();
  if (!product && !vendor) return [];
  const re = (s: string) => new RegExp(`(^|[^a-z0-9])${esc(s.toLowerCase())}([^a-z0-9]|$)`);
  const pRe = product ? re(product) : null, vRe = vendor ? re(vendor) : null;
  return analysed(cards).filter((c) => {
    const hay = `${c.text}\n${c.tech.join(" ").toLowerCase()}\n${c.evidence.toLowerCase()}\n${v(c).cves.map((x) => x.nvd_description ?? "").join(" ").toLowerCase()}`;
    // A product name of 4+ characters is distinctive enough on its own; a short one also needs the vendor.
    return pRe ? pRe.test(hay) && (product.length >= 4 || !vRe || vRe.test(hay)) : !!vRe && vRe.test(hay) && c.direct.some((d) => d.id === eq.component_id);
  }).sort(byDate);
}

// Incidents and Map share the same grouped stories on an unchanged feed.
export const feedIncidents = memoBySnapshot(incidents);
export const feedClaims = memoBySnapshot(unverifiedClaims);
