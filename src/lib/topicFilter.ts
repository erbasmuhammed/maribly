/**
 * Maritime + cyber topic filter for news sources (no AI). An item from a news source reaches the AI triage only
 * when its title and summary name both a maritime subject and a cyber subject. What a source already guarantees
 * is not asked again: maritime trade news is maritime, government CERT advisories are cyber.
 *
 * Sources about the technology that ships run on (ICS/OT, AI/autonomy, academic papers, vulnerability feeds) are
 * not news and keep the technology route; ransomware claims and threat-intelligence pulses are filtered for
 * maritime victims and topics when they are fetched.
 */

export type TopicGroup = "maritime_news" | "security_news" | "advisory_gov" | "gnss_news";

/** Which rule a source falls under, from its stored category, kind and URL; null = not a news source. */
export function topicGroup(src: { category?: string | null; kind?: string | null; url?: string | null }): TopicGroup | null {
  const c = (src.category ?? "").trim(), kind = src.kind ?? "", url = src.url ?? "";
  if (kind === "nga_msi" || kind === "ransomware_live" || kind === "ransomlook" || kind === "otx") return null; // filtered at fetch
  // This logistics feed covers air and road freight too. Require both topics.
  if (/^https:\/\/(?:www\.)?theloadstar\.com(?:\/|$)/i.test(url)) return "security_news";
  if (/^B ·|^Maritime news$|^Government · maritime$/.test(c) || kind === "jmic") return "maritime_news";
  if (/^E ·/.test(c)) return "security_news";
  if (/^C ·|^GNSS \/ navigation warnings$/.test(c)) return "gnss_news";
  if (/^A ·|^Government · CERT$/.test(c)) return /\/ics(?:[/-]|$)|ics-?advisor/i.test(url) ? null : "advisory_gov"; // ICS advisories: technology route
  return null;
}

const words = (list: string[]) => new RegExp(`(?<![A-Za-z0-9])(?:${list.join("|")})(?![A-Za-z0-9])`, "gi");
const caseWords = (list: string[]) => new RegExp(`(?<![A-Za-z0-9])(?:${list.join("|")})(?![A-Za-z0-9])`, "g");

// Maritime: ships, ports and the organisations and systems that only exist at sea. "Port" alone is avoided
// (network ports), as are GPS, satellite and radar on their own (aviation and land use them too).
const MARITIME = words([
  "ships?", "shipping", "shipowners?", "shipyards?", "shipboard", "shipbuild\\w*", "ship ?managers?", "vessels?", "maritime", "marine", "naval", "navy", "navies",
  "seafarers?", "mariners?", "sailors?", "offshore (?:wind|oil|gas|platforms?|rigs?|installations?|vessels?|energy|drilling|supply)", "subsea", "undersea", "seabed", "at sea", "high seas", "coast ?guard", "coastal",
  "seaports?", "port of", "ports? and (?:terminals|harbou?rs|shipping)", "port (?:operations|congestion|sector|industry|infrastructure|facilit\\w+|cranes?|workers?|calls?|state control)", "port authorit(?:y|ies)", "port operat\\w+", "port communit\\w+", "port terminals?", "port systems?", "port logistics", "harbou?rs?",
  "container (?:ships?|lines?|terminals?|shipping|vessels?)", "containerships?", "terminal operators?", "tankers?", "bulk carriers?", "lng carriers?", "freighters?",
  "cargo ships?", "ferr(?:y|ies)", "cruise (?:ships?|lines?)", "tug(?:boat)?s?", "fishing (?:vessels?|boats?)", "warships?", "submarines?", "frigates?", "dredg\\w+",
  "ecdis", "electronic chart\\w*", "voyage data recorders?", "gmdss", "vsat", "inmarsat", "bridge systems?", "autonomous (?:ships?|vessels?)", "uncrewed (?:surface )?vessels?", "usvs?",
  "classification societ(?:y|ies)", "shipbrokers?", "chartering", "bimco", "emsa", "marad", "ukmto", "jmic", "nato shipping",
  "maersk", "msc mediterranean", "hapag-lloyd", "cma cgm", "cosco", "evergreen marine", "dp world", "psa international", "kongsberg", "w[äa]rtsil[äa]", "furuno",
  "lloyd'?s register", "bureau veritas", "classnk", "dnv",
  // Sea areas, so interference reports that name only the sea count.
  "baltic", "black sea", "red sea", "north sea", "south china sea", "east china sea", "mediterranean", "persian gulf", "arabian gulf", "gulf of (?:finland|aden|oman|guinea|bothnia|mexico)",
  "strait of hormuz", "hormuz", "bab[- ]el[- ]mandeb", "malacca", "bosphorus", "suez", "panama canal", "english channel", "kattegat", "skagerrak",
]);
const MARITIME_CASE = caseWords(["AIS", "IMO", "USCG", "MASS", "VDR", "NMEA"]);
const CYBER_CASE = caseWords(["APT\\d*", "C2", "CISA", "CISO", "RCE"]);

// Cyber: attacks, weaknesses and the security trade; GNSS/AIS jamming and spoofing count. "Attack" alone does not
// (missile and drone attacks on ships), nor does "breach" alone (hull breach, breach of contract).
const CYBER = words([
  "cyber\\w*", "hack(?:s|ed|ers?|ing)?", "ransomware", "malware", "spyware", "wiper", "trojans?", "botnets?", "backdoors?", "rootkits?", "phishing", "smishing",
  "data breach\\w*", "security breach\\w*", "breached", "data lea\\w+", "leak sites?", "(?:cyber|data|double) extortion", "extortion (?:gangs?|groups?)", "ddos", "denial[- ]of[- ]service", "(?:network|system|computer) intrusions?", "intrusion detection", "infosec",
  "vulnerabilit(?:y|ies)", "exploit(?:s|ed|ing)?", "zero[- ]days?", "0-?days?", "cve-\\d{4}-\\d+", "security (?:flaws?|bugs?|updates?|patch\\w*|research\\w*|holes?)",
  "it security", "ot security", "ics security", "information security", "threat intelligence", "(?:stolen|leaked|harvested) credentials", "credential (?:theft|stuffing|harvesting)", "passwords?",
  "remote code execution", "unauthenticated", "authentication bypass", "privilege escalation", "penetration test\\w*", "pentest\\w*", "red team\\w*", "honeypots?",
  "jamming", "jammers?", "jammed (?:gps|gnss|signals?|receivers?)", "spoof(?:ing|ed|s)?", "(?:electronic|signal|navigation) warfare", "meaconing",
  "(?:gps|gnss|pnt)[- ]denied", "without (?:reliable )?(?:gps|gnss)", "(?:gps|gnss) attacks?", "(?:iacs )?ur e2[67]",
  "(?:gnss|gps|ais|radio|signal|satellite|navigation|electronic|rf) (?:interference|disruptions?|outages?|manipulation)",
  "interference (?:with|to|on|in|of) (?:gnss|gps|ais|navigation|satellite)", "(?:gnss|gps) (?:signals? )?(?:unreliable|unavailable|denied|degraded)",
]);

const uniq = (m: RegExpMatchArray | null) => [...new Set((m ?? []).map((x) => x.toLowerCase()))];
export function topicTerms(text: string) {
  return { maritime: [...uniq(text.match(MARITIME)), ...uniq(text.match(MARITIME_CASE))], cyber: [...uniq(text.match(CYBER)), ...uniq(text.match(CYBER_CASE))] };
}

export type TopicVerdict = { pass: boolean; maritime: string[]; cyber: string[]; reason: string };
const NEED: Record<TopicGroup, { maritime: boolean; cyber: boolean; label: string }> = {
  maritime_news: { maritime: false, cyber: true, label: "maritime news source" },
  security_news: { maritime: true, cyber: true, label: "general security news source" },
  advisory_gov: { maritime: true, cyber: false, label: "government security advisory source; no ship technology named either" },
  gnss_news: { maritime: true, cyber: true, label: "GNSS news source" },
};

/** CISA publishes its ICS advisories in its general feed too; their item links say so. */
export const isIcsAdvisoryUrl = (url: string) => /\/ics-?advisor\w*\/|\/icsma?-\d/i.test(url);

/** Maritime + cyber verdict for one item of a news source (title and summary only). A government advisory about a
 * technology that ships run on (`technology`: ICS/OT, embedded, navigation, AI/autonomy or a component's own
 * technology, found by the caller) keeps the technology route instead of needing a maritime term. */
export function topicFilter(text: string, group: TopicGroup, technology = false): TopicVerdict {
  const t = topicTerms(text), need = NEED[group];
  const maritimeOk = !!t.maritime.length || (group === "advisory_gov" && technology);
  const missing = [need.maritime && !maritimeOk ? "maritime" : "", need.cyber && !t.cyber.length ? "cyber security" : ""].filter(Boolean);
  return {
    pass: !missing.length, ...t,
    reason: missing.length ? `Maritime + cyber filter (${need.label}): no ${missing.join(" or ")} term in title/summary` : "",
  };
}

/** Geographic context alone is insufficient to attribute an observed event to a ship.
 * Evaluate publisher text before the member view removes the summary. */
export function hasVesselSubject(text: string): boolean {
  return /\b(?:ships?|shipboard|vessels?|mariners?|seafarers?|sailors?|tankers?|freighters?|ferr(?:y|ies)|containerships?|bulk carriers?|warships?|submarines?|frigates?|tugboats?|fishing boats?|patrol boats?|sailing yachts?|shipborne|ecdis|gmdss|voyage data recorders?|bridge systems?|automatic identification system)\b/i.test(text)
    || /\b(?:AIS|NMEA)\b/.test(text);
}

/** Require a maritime security verdict and evidence in the original headline or summary for the News reader. */
export function isMaritimeCyberNews(item: { title: string; summary?: string | null; triage_criterion?: string | null; screenedForReader?: boolean }) {
  if (item.triage_criterion !== "maritime" && item.triage_criterion !== "shore") return false;
  // Only the server projection sets this after screening the full publisher summary.
  if(item.screenedForReader === true) return true;
  const text = `${item.title}\n${item.summary ?? ""}`;
  if (item.triage_criterion === "maritime" && /\b(?:aircraft|airlines?|aviation|airports?|flights?|pilots?|airplanes?)\b/i.test(text) && !hasVesselSubject(text)) return false;
  const { maritime, cyber } = topicTerms(text);
  return maritime.length > 0 && cyber.length > 0;
}
