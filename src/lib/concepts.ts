/** Concept dictionary ("AI models") used to expand search, AI-feed and component-feed keywords. Pure, browser-safe. */
import { supabase } from "@/integrations/supabase/client";

export type ConceptEntry = { key: string; synonyms: string[]; related: string[] };

export const DEFAULT_CONCEPTS: ConceptEntry[] = [
  { key: "GNSS", synonyms: ["GPS", "Galileo", "GLONASS", "BeiDou", "PNT", "positioning", "satellite navigation"], related: [] },
  { key: "spoofing", synonyms: ["spoof", "spoofed", "false signals", "fake position", "manipulated position", "ghost targets", "fake targets"], related: ["jamming"] },
  { key: "jamming", synonyms: ["jammed", "interference", "disruption", "outage", "denial"], related: [] },
  { key: "AIS", synonyms: ["Automatic Identification System", "transponder", "vessel tracking"], related: [] },
  { key: "SATCOM", synonyms: ["VSAT", "satellite terminal", "Inmarsat", "Iridium", "Starlink", "Fleet Broadband"], related: [] },
  { key: "ECDIS", synonyms: ["electronic chart", "ENC", "chart display"], related: [] },
  { key: "VHF", synonyms: ["radio", "DSC", "MF/HF"], related: ["GMDSS"] },
  { key: "GMDSS", synonyms: [], related: ["VHF"] },
  { key: "RCC", synonyms: ["remote control centre", "remote control center", "shore control", "remote operation"], related: [] },
];

export async function fetchConcepts(): Promise<ConceptEntry[]> {
  const { data } = await supabase.from("app_meta").select("value").eq("key", "concepts").maybeSingle();
  const v = (data?.value as { concepts?: ConceptEntry[] } | null)?.concepts;
  return Array.isArray(v) ? v : DEFAULT_CONCEPTS;
}
export async function saveConcepts(concepts: ConceptEntry[]) {
  const { error } = await supabase.from("app_meta").upsert({ key: "concepts", value: { concepts } as never, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
}

export type Alt = { text: string; via: string | null }; // via = why this alternative was added
export type ExpandedTerm = { term: string; exact: boolean; alts: Alt[] };
type Ctx = { concepts: ConceptEntry[]; components?: { name: string; keywords: string[] }[]; kb?: { technique_id: string; name: string }[] };

const lc = (s: string) => s.trim().toLowerCase();

/** Expands one search term through the dictionary, component keywords and KB technique names. */
export function expandTerm(term: string, ctx: Ctx): Alt[] {
  const t = lc(term);
  const out = new Map<string, Alt>([[t, { text: t, via: null }]]);
  const add = (x: string, via: string) => { const k = lc(x); if (k && !out.has(k) && out.size < 40) out.set(k, { text: k, via }); };
  const byKey = new Map(ctx.concepts.map((c) => [lc(c.key), c]));
  for (const c of ctx.concepts) {
    const members = [c.key, ...c.synonyms].map(lc);
    if (!members.includes(t)) continue;
    members.forEach((m) => add(m, `≈ ${term}`));
    for (const r of c.related) {
      const rc = byKey.get(lc(r));
      [r, ...(rc?.synonyms ?? [])].forEach((m) => add(m, `related to ${term}`));
    }
  }
  // Component keywords expand a term only when it names the component (e.g. GNSS → "GNSS / GPS Receiver" keywords),
  // and never pull in keywords that belong to another concept (so "GNSS" does not expand to "spoofing").
  const otherConcept = (k: string) => ctx.concepts.some((c) => { const m = [c.key, ...c.synonyms].map(lc); return m.includes(k) && !m.includes(t); });
  for (const comp of ctx.components ?? []) {
    const nameTokens = lc(comp.name).split(/[^a-z0-9]+/);
    if (!nameTokens.includes(t)) continue;
    // Only acronym keywords (GPS, PNT…) — generic words like "timing" would flood results.
    (comp.keywords ?? []).filter((k) => /^[A-Z0-9]{2,}$/.test(k)).map(lc).filter((k) => !otherConcept(k)).forEach((k) => add(k, `≈ ${term} (component ${comp.name})`));
  }
  for (const k of ctx.kb ?? []) {
    if (lc(k.technique_id) === t) add(k.name, `technique ${k.technique_id}`);
  }
  return [...out.values()];
}

export function expandQuery(terms: string[], phrases: string[], ctx: Ctx): ExpandedTerm[] {
  return [
    ...terms.map((t) => ({ term: t, exact: false, alts: expandTerm(t, ctx) })),
    ...phrases.map((p) => ({ term: p, exact: true, alts: [{ text: lc(p), via: null }] })), // exact phrases are never expanded
  ];
}

/** "matched via" labels from the search RPC's `ord:alt` matches (only where the original term itself did not match). */
export function matchedVia(groups: ExpandedTerm[], matched: string[] | null | undefined) {
  if (!matched?.length) return [];
  const out: string[] = [];
  groups.forEach((g, i) => {
    const hit = matched.filter((m) => m.startsWith(`${i + 1}:`)).map((m) => m.slice(m.indexOf(":") + 1));
    if (!hit.length || hit.includes(lc(g.term))) return;
    const a = g.alts.find((x) => x.text === hit[0]);
    out.push(`${hit[0]} ${a?.via ?? `≈ ${g.term}`}`);
  });
  return out;
}

/** Does text contain the term or any expansion (word-start match)? Used by AI feeds and component feeds. */
export function textHasConcept(text: string, alts: Alt[]) {
  return alts.some((a) => new RegExp(`(?<![a-z0-9])${a.text.replace(/[.*+?^${}()|[\]\\/-]/g, "\\$&")}`, "i").test(text));
}

// Module-level context so pure feed matchers (AI feeds) can expand keyword concepts without threading it everywhere.
let current: Ctx = { concepts: DEFAULT_CONCEPTS };
export function setConceptContext(ctx: Ctx) { current = ctx; }
export function expandWithCurrent(term: string) { return expandTerm(term, current); }
