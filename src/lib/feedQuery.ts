/** Browser-safe feed query language: search operators, AI-feed definitions, mutes and alerts. Pure functions over FeedCard. */
import type { FeedCard } from "./useFeed";
import { expandWithCurrent, textHasConcept } from "./concepts";

export type ConceptType = "component" | "technique" | "cve" | "vendor" | "actor" | "malware" | "keyword";
export type Concept = { type: ConceptType; value: string; label: string };
export type Group = { op: "ANY" | "ALL" | "NOT"; concepts: Concept[] };
export type FeedDefinition = {
  groups: Group[]; matchIn: "title" | "all"; sources: string[]; minRelevance: number;
  gapsOnly: boolean; kevOnly: boolean; includeDownstream: boolean;
};
export type AlertRule = { enabled?: boolean; onGap?: boolean; onKev?: boolean; minRelevance?: number | null };

export const EMPTY_DEF: FeedDefinition = { groups: [{ op: "ANY", concepts: [] }], matchIn: "all", sources: [], minRelevance: 0, gapsOnly: false, kevOnly: false, includeDownstream: false };

const has = (list: string[], v: string) => list.some((x) => x.toLowerCase() === v.toLowerCase());
const textOf = (c: FeedCard, matchIn: "title" | "all") => matchIn === "title" ? c.item.title.toLowerCase() : `${c.text}\n${c.evidence.toLowerCase()}`;

export function compMatch(c: FeedCard, id: string, downstream: boolean) {
  const hit = (x: string) => x === id || x.startsWith(`${id}.`);
  return c.direct.some((d) => hit(d.id)) || (downstream && c.downstream.some(hit));
}

export function conceptMatch(c: FeedCard, k: Concept, def: Pick<FeedDefinition, "matchIn" | "includeDownstream">) {
  const v = k.value.trim(); const lv = v.toLowerCase();
  switch (k.type) {
    case "component": return compMatch(c, v, def.includeDownstream);
    case "technique": return c.ttps.some((t) => t.id.toUpperCase() === v.toUpperCase());
    case "cve": return has(c.cves, v) || has(c.kev, v) || textOf(c, def.matchIn).includes(lv);
    case "vendor": return has(c.tech, v) || c.tech.some((t) => t.toLowerCase().includes(lv)) || textOf(c, def.matchIn).includes(lv);
    case "actor": return has(c.actors, v) || textOf(c, def.matchIn).includes(lv);
    case "malware": return has(c.malware, v) || textOf(c, def.matchIn).includes(lv);
    case "keyword": return textOf(c, def.matchIn).includes(lv) || (!v.includes(" ") ? textHasConcept(textOf(c, def.matchIn), expandWithCurrent(v)) : false);
  }
}

export function matchDefinition(c: FeedCard, def: FeedDefinition) {
  if (def.sources.length && !def.sources.includes(c.item.source_id)) return false;
  if ((c.item.relevance ?? 0) < def.minRelevance) return false;
  if (def.gapsOnly && c.newToModel + c.newForComponent === 0) return false;
  if (def.kevOnly && !c.kev.length) return false;
  let any = false;
  for (const g of def.groups) {
    if (!g.concepts.length) continue;
    any = true;
    const hits = g.concepts.map((k) => conceptMatch(c, k, def));
    if (g.op === "ANY" && !hits.some(Boolean)) return false;
    if (g.op === "ALL" && !hits.every(Boolean)) return false;
    if (g.op === "NOT" && hits.some(Boolean)) return false;
  }
  return any || def.sources.length > 0 || def.gapsOnly || def.kevOnly;
}

// ---------- Search operators ----------
export type Filter = { key: string; value: string; raw: string };
export type ParsedQuery = { text: string; terms: string[]; phrases: string[]; excludes: string[]; filters: Filter[] };
const OPS = ["source", "component", "ttp", "cve", "framework", "gap", "after", "before"];

export function parseQuery(q: string): ParsedQuery {
  const out: ParsedQuery = { text: "", terms: [], phrases: [], excludes: [], filters: [] };
  const re = /(-?)(?:(\w+):)?(?:"([^"]*)"|(\S+))/g;
  let m: RegExpExecArray | null;
  const ft: string[] = [];
  while ((m = re.exec(q))) {
    const [raw, neg, key, quoted, bare] = m;
    const val = (quoted ?? bare ?? "").trim();
    if (!val) continue;
    if (key && OPS.includes(key.toLowerCase())) { out.filters.push({ key: key.toLowerCase(), value: val, raw }); continue; }
    const word = key ? `${key}:${val}` : val;
    if (neg) { out.excludes.push(word); ft.push(`-${quoted !== undefined ? `"${word}"` : word}`); }
    else if (quoted !== undefined) { out.phrases.push(word); ft.push(`"${word}"`); }
    else { out.terms.push(word); ft.push(word); }
  }
  out.text = ft.join(" ");
  return out;
}

export function removeToken(q: string, raw: string) { return q.replace(raw, "").replace(/\s+/g, " ").trim(); }

const FW: Record<string, string> = { ics: "ATT&CK ICS", enterprise: "ATT&CK Enterprise", atlas: "ATLAS", emb3d: "EMB3D" };

export function matchFilters(c: FeedCard, filters: Filter[]) {
  return filters.every((f) => {
    const v = f.value.toLowerCase();
    switch (f.key) {
      case "source": return (c.source?.name ?? "").toLowerCase().includes(v) || (c.source?.kind ?? "").toLowerCase() === v;
      case "component": return compMatch(c, f.value, false) || c.direct.some((d) => d.name.toLowerCase().includes(v));
      case "ttp": return c.ttps.some((t) => t.id.toLowerCase() === v || t.name.toLowerCase().includes(v));
      case "cve": return c.cves.some((x) => x.toLowerCase() === v) || c.text.includes(v);
      case "framework": return c.ttps.some((t) => t.framework === (FW[v] ?? f.value));
      case "gap": return v === "new_to_model" ? c.newToModel > 0 : v === "new_for_component" ? c.newForComponent > 0 : v === "none" ? c.newToModel + c.newForComponent === 0 : c.newToModel + c.newForComponent > 0;
      case "after": return Date.parse(c.date) >= Date.parse(f.value);
      case "before": return Date.parse(c.date) < Date.parse(f.value);
      default: return true;
    }
  });
}

/** Turns a search query into a reusable AI-feed definition (free text becomes keyword concepts). */
export function queryToDefinition(q: string): FeedDefinition {
  const p = parseQuery(q);
  const groups: Group[] = [];
  const kw = (v: string): Concept => ({ type: "keyword", value: v, label: v });
  [...p.terms, ...p.phrases].forEach((t) => groups.push({ op: "ALL", concepts: [kw(t)] }));
  if (p.excludes.length) groups.push({ op: "NOT", concepts: p.excludes.map(kw) });
  for (const f of p.filters) {
    if (f.key === "component") groups.push({ op: "ANY", concepts: [{ type: "component", value: f.value, label: f.value }] });
    if (f.key === "ttp") groups.push({ op: "ANY", concepts: [{ type: "technique", value: f.value.toUpperCase(), label: f.value.toUpperCase() }] });
    if (f.key === "cve") groups.push({ op: "ANY", concepts: [{ type: "cve", value: f.value.toUpperCase(), label: f.value.toUpperCase() }] });
  }
  return { ...EMPTY_DEF, groups: groups.length ? groups : EMPTY_DEF.groups, gapsOnly: p.filters.some((f) => f.key === "gap" && f.value !== "none") };
}

// ---------- Mutes ----------
export function isMuted(c: FeedCard, mutes: { feed_key: string | null; kind: string; value: string }[], feedKey: string) {
  return mutes.some((m) => (m.feed_key === null || m.feed_key === feedKey) &&
    (m.kind === "source" ? m.value === c.item.source_id : c.text.includes(m.value.toLowerCase())));
}

// ---------- Alerts ----------
export function alertReasons(c: FeedCard, rule: AlertRule) {
  if (!rule.enabled) return [];
  const r: string[] = [];
  if (rule.onGap && c.newToModel > 0) r.push("new to model");
  if (rule.onGap && c.newForComponent > 0) r.push("new for this component");
  if (rule.onKev && c.kev.length) r.push(`KEV ${c.kev[0]}`);
  if (rule.minRelevance != null && (c.item.relevance ?? 0) >= rule.minRelevance) r.push(`relevance ≥ ${rule.minRelevance}`);
  return r;
}
