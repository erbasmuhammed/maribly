/**
 * Readable headlines for news cards and lists. The stored title is never changed (the item page shows it as the
 * original title); this only reshapes how it is shown. Deterministic text rules, no AI:
 *  - "CVE-2026-1234: The shared AIS login routing selects …" → "Shared AIS login routing selects …" with the CVE id
 *    returned separately (cards show it as a chip); "CVE-… (Product): …" keeps the product as the lead.
 *  - "Ransomware claim (unverified): maersk — Whitearmor" → victim and group returned separately, so the caller can
 *    say "Maersk named on Whitearmor's leak site" in the reader's language next to an "Unverified claim" tag.
 *  - HTML or JATS markup a publisher left in a title ("&lt;B&gt;…&lt;/b&gt;") is removed.
 *  - TITLES IN CAPITALS (navigational warnings, some papers) → sentence case in any script, keeping short codes
 *    (GPS, NAVAREA, AIS) and bracketed acronyms ("(MSC)") upper case.
 *  - Reposted titles ending in " – Defence Blog" or " | Publisher" lose the trailing publisher name.
 */

export type Headline = { text: string; cve?: string; claim?: { victim: string; group: string }; changed: boolean };

const ENTITY: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decodeEntities = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) =>
  e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENTITY[e.toLowerCase()] ?? m);
// Formatting inside a word ("<b>internation</b>al", "H<sub>2</sub>O") joins up; any other tag is a word break.
const INLINE_TAG = /<\/?(?:b|i|u|em|strong|sup|sub|scp|small|span|mml:[a-z]+|jats:(?:italic|bold|sub|sup|sc|underline))(?:\s[^>]*)?\/?>/gi;
/** Plain text of a title or abstract that a publisher sent with HTML or JATS markup, escaped or not
 * ("&lt;B&gt;Title&lt;/b&gt;", "<i>in situ</i>"). */
export function plainText(s: string): string {
  let t = s;
  for (let i = 0; i < 2 && /&(#x[0-9a-f]+|#\d+|[a-z]+);/i.test(t); i++) t = decodeEntities(t);
  return t.replace(INLINE_TAG, "").replace(/<\/?[a-z][^<>]*>/gi, " ").replace(/\s+/g, " ").trim();
}

const CVE_TITLE = /^(CVE-\d{4}-\d{4,})\s*(?:\(([^)]{1,60})\))?\s*[:–—-]\s*(.+)$/s;
const CLAIM_TITLE = /^Ransomware claim \(unverified\):\s*(.+?)\s+—\s+(.+)$/;
// Keep acronyms and codes upper case when sentence-casing a title written in capitals.
const KEEP_UPPER = /^(?:[A-Z]*\d[A-Z\d/-]*|[IVX]{1,4}|NAVAREA|HYDROLANT|HYDROPAC|HYDROARC|GPS|GNSS|AIS|PNT|NGA|IMO|USCG|NATO|EU|UK|US|USA|UTC|VHF|UHF|HF|NM|LNG|LPG|ECDIS|GMDSS|NAVTEX)$/;

/** Upper-case the first letter of a victim name written all in lower case ("maersk" → "Maersk"); domains stay. */
function nameCase(s: string): string {
  if (s !== s.toLowerCase() || /\.[a-z]{2,}$/.test(s)) return s;
  return s.replace(/(^|[\s-])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());
}

// NVD descriptions often open with what the product is ("Tract is a tiny … toolkit.") and a version range.
const PRODUCT_INTRO = /^[^.;]{1,90}?\b(?:is|are)\s+(?:an?|the)\s/i;
const VERSION_LEAD = /^(?:(?:prior to|before|in|from|starting (?:in|with)|versions?)\s+(?:versions?\s+)?[\w.,\s-]{1,40}?(?:and (?:earlier|later|prior|before)\s*)?,\s+)/i;

/** The sentence of a CVE description that says what the flaw is, shortened to its first clause and capitalised. */
function clause(desc: string): string {
  const all = desc.replace(/\s+/g, " ").replace(/…$/, "").trim();
  const sentences = all.split(/(?<=[a-z0-9)][.;])\s+(?=[A-Z])/);
  let s = sentences.find((x) => !PRODUCT_INTRO.test(x)) ?? sentences[0] ?? all;
  s = s.replace(VERSION_LEAD, "");
  if (s.length < 25) s = sentences[0] ?? all;
  const cut = s.search(/(?<=\w)(?:[.;]\s|\s+—\s|,\s+(?:which|allowing|leading|resulting|that allows)\b)/);
  if (cut > 30) s = s.slice(0, cut);
  s = s.replace(/^(?:the|a|an)\s+/i, "").replace(/[.;,]\s*$/, "");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function sentenceCase(s: string): string {
  let first = true;
  // Letters of any script ("CIBERSEGURANÇA" is one word, not "CIBERSEGURAN" + "Ç" + "A").
  return s.replace(/[\p{L}\p{N}/-]+/gu, (w, at: number) => {
    // An acronym in brackets stays as written: "Mediterranean Shipping Company (MSC)".
    const bracketed = s[at - 1] === "(" && s[at + w.length] === ")" && w.length <= 6;
    if (KEEP_UPPER.test(w) || bracketed) { first = false; return w; }
    const out = first ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : w.toLowerCase();
    first = false;
    return out;
  });
}

export function headline(title: string): Headline {
  const raw = plainText(title);
  const claim = CLAIM_TITLE.exec(raw);
  if (claim) return { text: raw, claim: { victim: nameCase(claim[1]!.trim()), group: claim[2]!.trim() }, changed: true };
  const cve = CVE_TITLE.exec(raw);
  if (cve) {
    const body = clause(cve[3]!);
    return { text: cve[2] ? `${cve[2].trim()}: ${body.charAt(0).toLowerCase() + body.slice(1)}` : body, cve: cve[1]!, changed: true };
  }
  let text = raw;
  const letters = text.replace(/[^\p{L}]/gu, "");
  if (letters.length >= 12 && (letters.match(/\p{Lu}/gu)?.length ?? 0) / letters.length > 0.85) text = sentenceCase(text);
  // "Headline – Defence Blog", "Headline | Publisher": a short trailing publisher name after an en dash or a bar.
  // Only when every word of it is capitalised (or a connector), so "GPS jamming – what we know" keeps its tail.
  text = text.replace(/\s+(?:–|\|)\s+([^–|]{2,48})$/, (m, tail: string) => {
    const words = tail.trim().split(/\s+/);
    return words.length <= 6 && words.every((w) => /^(?:[A-Z0-9][\w.'’&-]*|and|of|the|for|&)$/.test(w)) && /^[A-Z0-9]/.test(words[0]!) ? "" : m;
  });
  // Removing markup alone is not a change worth showing the original for; the original is shown without markup.
  return { text, changed: text !== raw };
}
