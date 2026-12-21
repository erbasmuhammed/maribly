// Short explanations of maritime and security terms, shown when the reader points at a term, so a navigator does not
// need to know ATT&CK and a security analyst does not need to know ECDIS. Pure; tested in src/lib/glossary.test.ts.

/** term -> one-line explanation. Acronyms match case-sensitively; words match in any case. */
export const GLOSSARY: Record<string, string> = {
  AIS: "Automatic Identification System: ships broadcast their identity, position and course by radio so others can see them.",
  GNSS: "Global Navigation Satellite Systems (GPS, Galileo, GLONASS, BeiDou): the satellites a ship uses to know its position.",
  GPS: "The US satellite navigation system; often used as shorthand for all satellite positioning.",
  ECDIS: "Electronic Chart Display and Information System: the electronic chart the ship navigates by.",
  VSAT: "Very Small Aperture Terminal: the satellite internet link between a ship and shore.",
  PLC: "Programmable Logic Controller: a small industrial computer that controls machinery such as pumps or engines.",
  OT: "Operational Technology: systems that control physical equipment, as opposed to office IT.",
  ICS: "Industrial Control System: the control computers and networks that run machinery.",
  CVE: "Common Vulnerabilities and Exposures: the public ID given to a known software or hardware flaw.",
  KEV: "Known Exploited Vulnerabilities: the US CISA list of flaws attackers are known to use.",
  EPSS: "Exploit Prediction Scoring System: the estimated chance that a flaw is exploited in the next 30 days.",
  "ATT&CK": "MITRE ATT&CK: a public catalogue of attacker techniques; T-numbers are its technique IDs.",
  EMB3D: "MITRE EMB3D: a catalogue of threats to embedded devices; TID-numbers are its IDs.",
  ATLAS: "MITRE ATLAS: a catalogue of attacks on AI and machine-learning systems.",
  spoofing: "Sending false signals or data that look genuine, for example a fake GPS position.",
  jamming: "Drowning out a radio signal with noise so it cannot be received.",
  "dead reckoning": "Estimating position from the last known fix, heading, speed and time, without satellites.",
  ransomware: "Malware that locks or encrypts systems and demands payment to restore them.",
  autopilot: "The system that keeps the ship on a set heading or track.",
  radar: "Detects ships, land and obstacles by radio echoes, independently of satellites and AIS.",
};

export type GlossaryPart = { text: string; term?: string; explanation?: string };

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const isAcronym = (t: string) => t === t.toUpperCase();
// Longest terms first so "dead reckoning" wins over shorter overlaps.
const TERMS = Object.keys(GLOSSARY).sort((a, b) => b.length - a.length);
const RE = new RegExp(TERMS.map((t) => (isAcronym(t) ? `(?<![\\w&])${escape(t)}(?![\\w&])` : `\\b${escape(t)}\\b`)).join("|"), "gi");

/** Splits text into plain parts and glossary terms; each term is marked once (its first occurrence). */
export function glossaryParts(text: string): GlossaryPart[] {
  const out: GlossaryPart[] = [];
  const seen = new Set<string>();
  let last = 0;
  for (const m of text.matchAll(RE)) {
    const found = m[0];
    const term = TERMS.find((t) => (isAcronym(t) ? t === found : t.toLowerCase() === found.toLowerCase()));
    if (!term || seen.has(term)) continue;
    seen.add(term);
    if (m.index! > last) out.push({ text: text.slice(last, m.index) });
    out.push({ text: found, term, explanation: GLOSSARY[term]! });
    last = m.index! + found.length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}
