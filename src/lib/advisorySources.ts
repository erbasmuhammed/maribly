/**
 * Two structured sources without RSS:
 * - CSAF provider directories (kind "csaf_dir", e.g. Schneider Electric): the standard `changes.csv` at the
 *   directory root lists every advisory with its last change; the newest are fetched and kept as title, the
 *   publisher's notice link (PDF/HTML) and the summary/general notes (legal disclaimers dropped).
 * - ransomware.live recent victims (kind "ransomware_live"): claims that ransomware groups post on their leak
 *   sites, as indexed by ransomware.live (free API, non-commercial use). The stored URL may carry `activity`
 *   (sector, e.g. Transportation) and `match` (groups like papers.ts) — both applied here and never sent. Only the
 *   victim name, group, country, sector, date, short description and the ransomware.live page are kept; leak-site
 *   links, screenshots and data sizes are dropped. Every item says the claim is the group's and unverified.
 *   With RANSOMWARELIVE_API_KEY set, the same filters run on the free key-based PRO API (no delay, no 1/min limit).
 * - RansomLook recent posts (kind "ransomlook", CC BY 4.0): the same claims from a second, open tracker. It has no
 *   sector, so only victims whose name, website or description names a maritime term are kept; same title format,
 *   so a victim listed by both trackers is merged as "also reported by".
 * - AlienVault OTX pulses (kind "otx", free OTX_API_KEY): community threat reports found by maritime search terms,
 *   kept only when the pulse itself names a maritime subject; ATT&CK IDs, tags and references are kept.
 */
import { topicTerms } from "./topicFilter";
import { matchesGroups, parseMatch } from "./papers";

type Raw = { url: string; title: string; summary: string; content: string; published_at: string | null };

// ---------- CSAF directory ----------
/** Newest advisory paths from a CSAF changes.csv ("path","timestamp"), changed on or after `since`. */
export function csafChanges(csv: string, since: Date, limit = 15): { path: string; changed: string }[] {
  return csv.split(/\r?\n/).map((line) => line.split(",").map((c) => c.trim().replace(/^"|"$/g, "")))
    .filter(([p, t]) => p && t && p.endsWith(".json") && !isNaN(Date.parse(t)) && Date.parse(t) >= +since)
    .map(([path, changed]) => ({ path: path!, changed: changed! }))
    .sort((a, b) => Date.parse(b.changed) - Date.parse(a.changed) || b.path.localeCompare(a.path))
    .slice(0, limit);
}
export type CsafDoc = { document?: {
  title?: string; tracking?: { id?: string; current_release_date?: string; initial_release_date?: string };
  notes?: { category?: string; title?: string; text?: string }[]; references?: { category?: string; summary?: string; url?: string }[];
} };
export function parseCsafDoc(doc: CsafDoc, jsonUrl: string): Raw | null {
  const d = doc.document;
  const id = d?.tracking?.id ?? jsonUrl.split("/").pop()?.replace(/\.json$/, "") ?? "";
  const title = (d?.title ?? "").replace(/\s+/g, " ").trim();
  if (!title) return null;
  const refs = (d?.references ?? []).filter((r) => r.url && /^https:\/\//.test(r.url));
  const notice = refs.find((r) => r.category === "self" && !/\.json(\?|$)/i.test(r.url!))?.url ?? refs.find((r) => r.category === "self")?.url ?? jsonUrl;
  const notes = (d?.notes ?? []).filter((n) => n.category !== "legal_disclaimer" && n.text)
    .sort((a, b) => Number(b.category === "summary") - Number(a.category === "summary"))
    .map((n) => (n.title ? `${n.title}\n${n.text}` : n.text!)).join("\n\n").trim();
  const released = d?.tracking?.current_release_date ?? d?.tracking?.initial_release_date ?? null;
  const updated = d?.tracking?.initial_release_date && released && d.tracking.initial_release_date.slice(0, 10) !== released.slice(0, 10);
  const head = `${id}${updated ? ` (updated ${released!.slice(0, 10)})` : ""}: ${title}`;
  return { url: notice, title: head, summary: notes.slice(0, 700), content: [head, notes].filter(Boolean).join("\n\n"), published_at: released && !isNaN(Date.parse(released)) ? new Date(released).toISOString() : null };
}

// ---------- ransomware.live ----------
export type Victim = { victim?: string; group?: string; country?: string; activity?: string; description?: string; discovered?: string; attackdate?: string; domain?: string; url?: string };
export function ransomwareFilter(stored: string): { url: string; activity: RegExp | null; match: ReturnType<typeof parseMatch> } {
  const u = new URL(stored);
  const act = u.searchParams.get("activity");
  const match = parseMatch(u.searchParams.get("match"));
  u.searchParams.delete("activity"); u.searchParams.delete("match");
  return { url: u.toString(), activity: act ? new RegExp(act.split("|").map((a) => a.replace(/[.*+?^${}()[\]\\]/g, "\\$&")).join("|"), "i") : null, match };
}
const b64 = (s: string) => btoa(Array.from(new TextEncoder().encode(s), (b) => String.fromCharCode(b)).join(""));
/** Victim rows from the v2 API (an array) or the PRO API (an object holding the array); null if neither. */
export function victimRows(json: unknown): Victim[] | null {
  if (Array.isArray(json)) return json as Victim[];
  const o = (json ?? {}) as Record<string, unknown>;
  for (const k of ["victims", "data", "results"]) if (Array.isArray(o[k])) return o[k] as Victim[];
  return null;
}
export function parseVictims(json: unknown, f: { activity: RegExp | null; match: ReturnType<typeof parseMatch> }, since: Date, via = "ransomware.live"): Raw[] {
  const rows = victimRows(json) ?? [];
  return rows.flatMap((v) => {
    const victim = (v.victim ?? "").replace(/\s+/g, " ").trim(), group = (v.group ?? "").trim();
    const when = v.discovered ?? v.attackdate ?? null;
    if (!victim || !group || !when || isNaN(Date.parse(when)) || Date.parse(when) < +since) return [];
    if (f.activity && !f.activity.test(v.activity ?? "")) return [];
    const desc = (v.description ?? "").replace(/\s+/g, " ").trim().slice(0, 400);
    if (!matchesGroups(`${victim} ${desc} ${v.domain ?? ""}`, f.match)) return [];
    const page = v.url && /^https:\/\/www\.ransomware\.live\/id\//.test(v.url) ? v.url : `https://www.ransomware.live/id/${b64(`${victim}@${group}`)}`;
    const date = new Date(when).toISOString();
    const lead = `The ransomware group ${group} listed ${victim}${v.country ? ` (${v.country})` : ""} on its leak site on ${date.slice(0, 10)}${v.activity ? `; sector: ${v.activity}` : ""}. This is the group's claim as indexed by ${via} and has not been verified.`;
    return [{
      url: page, title: `Ransomware claim (unverified): ${victim} — ${group}`, summary: [lead, desc].filter(Boolean).join(" ").slice(0, 700),
      content: [lead, desc && `Group's description: ${desc}`, v.domain && `Victim website: ${v.domain}`].filter(Boolean).join("\n\n"), published_at: date,
    }];
  });
}

// ---------- RansomLook ----------
export type RansomLookPost = { post_title?: string; group_name?: string; discovered?: string; description?: string; website?: string; link?: string; screen?: string };
/** RansomLook posts (GET /api/last/<days>) of maritime victims: name, website or description must match `match`. */
export function parseRansomLook(json: unknown, match: ReturnType<typeof parseMatch>, since: Date): Raw[] {
  const rows = Array.isArray(json) ? (json as RansomLookPost[]) : [];
  return rows.flatMap((p) => {
    const victim = (p.post_title ?? "").replace(/\s+/g, " ").trim(), group = (p.group_name ?? "").trim();
    const when = p.discovered ? new Date(/Z$|[+-]\d\d:?\d\d$/.test(p.discovered) ? p.discovered : `${p.discovered.replace(" ", "T")}Z`) : null;
    if (!victim || !group || !when || isNaN(+when) || +when < +since) return [];
    const desc = (p.description ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 400);
    const site = /^https?:\/\//.test(p.website ?? "") || /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(p.website ?? "") ? p.website! : "";
    if (!matchesGroups(`${victim} ${desc} ${site}`, match)) return [];
    const date = when.toISOString();
    const lead = `The ransomware group ${group} listed ${victim} on its leak site on ${date.slice(0, 10)}. This is the group's claim as indexed by RansomLook (CC BY 4.0) and has not been verified.`;
    return [{
      url: `https://ransomlook.io/group/${encodeURIComponent(group)}?victim=${encodeURIComponent(victim)}`, title: `Ransomware claim (unverified): ${victim} — ${group}`,
      summary: [lead, desc].filter(Boolean).join(" ").slice(0, 700),
      content: [lead, desc && `Group's description: ${desc}`, site && `Victim website: ${site}`].filter(Boolean).join("\n\n"), published_at: date,
    }];
  });
}

// ---------- AlienVault OTX ----------
export type OtxPulse = { id?: string; name?: string; description?: string; author_name?: string; created?: string; modified?: string; tags?: string[]; industries?: string[];
  targeted_countries?: string[]; malware_families?: (string | { display_name?: string; id?: string })[]; adversary?: string; references?: string[];
  attack_ids?: (string | { id?: string; display_name?: string; name?: string })[] };
/** Delivery-company phishing lures say "shipping" without being about shipping at sea. */
const SHIPPING_LURE = /\b(?:invoice|parcel|package|delivery|courier|tracking number|dhl|fedex|ups|usps|shipment notification)\b/i;
/** OTX pulses (GET /api/v1/search/pulses) that name a maritime subject themselves, changed since `since`. */
export function parseOtxPulses(json: unknown, since: Date): Raw[] {
  const rows = ((json ?? {}) as { results?: OtxPulse[] }).results ?? [];
  return rows.flatMap((p) => {
    const name = (p.name ?? "").replace(/\s+/g, " ").trim();
    const when = p.modified ?? p.created ?? null;
    if (!p.id || !name || !when || isNaN(Date.parse(when)) || Date.parse(when) < +since) return [];
    const desc = (p.description ?? "").replace(/\s+/g, " ").trim();
    const tags = [...(p.tags ?? []), ...(p.industries ?? [])].map((t) => String(t).trim()).filter(Boolean);
    const maritime = topicTerms(`${name}\n${desc}\n${tags.join(", ")}`).maritime;
    if (!maritime.length || (maritime.every((m) => m === "shipping") && SHIPPING_LURE.test(`${name} ${desc}`))) return [];
    const attack = [...new Set((p.attack_ids ?? []).map((a) => (typeof a === "string" ? a : a.id ?? "")).filter((a) => /^T\d{4}(\.\d{3})?$/.test(a)))];
    const malware = (p.malware_families ?? []).map((m) => (typeof m === "string" ? m : m.display_name ?? m.id ?? "")).filter(Boolean);
    const refs = (p.references ?? []).filter((r) => /^https:\/\//.test(r)).slice(0, 5);
    const facts = [p.adversary && `Adversary: ${p.adversary}`, malware.length && `Malware: ${malware.join(", ")}`, attack.length && `ATT&CK: ${attack.join(", ")}`,
      tags.length && `Tags: ${tags.slice(0, 12).join(", ")}`, p.targeted_countries?.length && `Targeted countries: ${p.targeted_countries.join(", ")}`].filter(Boolean) as string[];
    const by = `Community threat report (OTX pulse${p.author_name ? ` by ${p.author_name}` : ""}).`;
    return [{
      url: `https://otx.alienvault.com/pulse/${encodeURIComponent(p.id)}`, title: name,
      summary: [by, desc.slice(0, 450), facts.slice(0, 3).join(" · ")].filter(Boolean).join(" ").slice(0, 700),
      content: [by, desc.slice(0, 3000), ...facts, refs.length && `References:\n${refs.join("\n")}`].filter(Boolean).join("\n\n"),
      published_at: new Date(p.created && !isNaN(Date.parse(p.created)) ? p.created : when).toISOString(),
    }];
  });
}
