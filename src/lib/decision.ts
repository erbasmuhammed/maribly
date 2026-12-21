// Analyst decision layer: deterministic computations for priorities, coverage, timelines and "Why?" explanations (no AI).
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import { fetchComponents, fetchCrosswalk, fetchEdges, fetchExtractions, fetchKbSync, fetchReportsLite, fetchReviews, latestByReport, type EdgeRow, type ExtractionRow, type Report, type Review } from "./data";
import { fetchFeedItems, type FeedItem } from "./feedData";
import { collectGapFindings, type GapFinding } from "./gapSummary";
import { useNovelty } from "./useNovelty";
import { noveltyFindings, threatComponents, type Component, type CrosswalkRow, type NoveltyFinding } from "./analysis";

export type KbTech = { framework: string; technique_id: string; name: string; tactics: string[]; description_short: string; is_subtechnique: boolean; deprecated: boolean };
export async function fetchKbTechniques() {
  const out: KbTech[] = [];
  for (let from = 0; ; from += 1000) {
    const r = await supabase.from("kb_techniques").select("framework,technique_id,name,tactics,description_short,is_subtechnique,deprecated").range(from, from + 999);
    if (r.error) throw new Error(r.error.message);
    out.push(...(r.data as KbTech[])); if (r.data.length < 1000) break;
  }
  return out;
}

export const WINDOWS = [7, 30, 90] as const;
export type Window = (typeof WINDOWS)[number] | 0; // 0 = all time
export const FRAMEWORKS = ["ATT&CK ICS", "ATT&CK Enterprise", "ATLAS", "EMB3D"] as const;
export const TACTIC_ORDER: Record<string, string[]> = {
  "ATT&CK ICS": ["initial-access", "execution", "persistence", "privilege-escalation", "evasion", "discovery", "lateral-movement", "collection", "command-and-control", "inhibit-response-function", "impair-process-control", "impact"],
  "ATT&CK Enterprise": ["reconnaissance", "resource-development", "initial-access", "execution", "persistence", "privilege-escalation", "stealth", "defense-impairment", "credential-access", "discovery", "lateral-movement", "collection", "command-and-control", "exfiltration", "impact"],
  ATLAS: ["Reconnaissance", "Resource Development", "Initial Access", "AI Model Access", "Execution", "Persistence", "Privilege Escalation", "Defense Evasion", "Credential Access", "Discovery", "Lateral Movement", "Collection", "AI Attack Adaptation", "Command and Control", "Exfiltration", "Impact"],
  EMB3D: ["hardware", "system software", "application software", "networking"],
};
export const tacticLabel = (t: string) => t.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

/** Loads everything the decision layer needs. */
export function useDecisionData() {
  const comps = useQuery({ queryKey: ["components"], queryFn: fetchComponents });
  const edges = useQuery({ queryKey: ["edges"], queryFn: fetchEdges });
  const reports = useQuery({ queryKey: ["reports"], queryFn: fetchReportsLite });
  const ex = useQuery({ queryKey: ["extractions"], queryFn: fetchExtractions });
  const rv = useQuery({ queryKey: ["reviews"], queryFn: fetchReviews });
  const items = useQuery({ queryKey: ["feed_items"], queryFn: fetchFeedItems });
  const kb = useQuery({ queryKey: ["kb_techniques_full"], queryFn: fetchKbTechniques, staleTime: 600_000 });
  const cw = useQuery({ queryKey: ["crosswalk"], queryFn: fetchCrosswalk, staleTime: 60_000 });
  const kbSync = useQuery({ queryKey: ["kb_sync"], queryFn: fetchKbSync });
  const nov = useNovelty();
  const data = useMemo(() => {
    if (!comps.data || !reports.data || !ex.data || !rv.data || !nov) return null;
    const reportMap = new Map(reports.data.map((r) => [r.id, r]));
    const itemByReport = new Map<string, FeedItem>();
    for (const i of items.data ?? []) if (i.report_id && !itemByReport.has(i.report_id)) itemByReport.set(i.report_id, i);
    const latest = [...latestByReport(ex.data).values()].filter((e) => { const r = reportMap.get(e.report_id); return !!r; });
    const dateOf = (reportId: string) => { const r = reportMap.get(reportId); const i = itemByReport.get(reportId); return i?.published_at ?? r?.published_date ?? i?.fetched_at ?? r?.created_at ?? new Date().toISOString(); };
    const relevanceOf = (reportId: string) => itemByReport.get(reportId)?.relevance ?? 1;
    const gaps = collectGapFindings(ex.data, reports.data, rv.data, nov);
    // All direct findings (incl. ALREADY_MODELLED) per extraction for coverage.
    const findings = latest.flatMap((e) => noveltyFindings(e.validated, [], nov.idx, nov.resolve, nov.equiv).map((f) => ({ ...f, report_id: e.report_id, extraction_id: e.id })));
    return { comps: comps.data, edges: edges.data ?? [], reports: reports.data, reportMap, latest, reviews: rv.data, items: items.data ?? [], itemByReport, kb: kb.data ?? [], crosswalk: cw.data ?? [], kbSync: kbSync.data ?? [], nov, gaps, findings, dateOf, relevanceOf };
  }, [comps.data, edges.data, reports.data, ex.data, rv.data, items.data, kb.data, cw.data, kbSync.data, nov]);
  return { data, loading: !data };
}
export type DecisionData = NonNullable<ReturnType<typeof useDecisionData>["data"]>;
export type Finding = NoveltyFinding & { report_id: string; extraction_id: string };

const inWindow = (iso: string, w: Window) => !w || Date.now() - Date.parse(iso) <= w * 86400e3;

export function reachOf(id: string, edges: EdgeRow[], comps: Component[]) {
  const out = new Map<string, string[]>(); for (const c of comps) out.set(c.id, [...(c.downstream ?? [])]);
  for (const e of edges) out.set(e.from_id, [...(out.get(e.from_id) ?? []), e.to_id]);
  const seen = new Set<string>(); const q = [id];
  while (q.length) { const c = q.shift()!; for (const n of out.get(c) ?? []) if (n !== id && !seen.has(n)) { seen.add(n); q.push(n); } }
  return seen;
}

export type ImpactMode = "risk" | "reach" | "combined";
export type PriorityRow = {
  c: Component; activity: number; impact: number; risk: number; reach: number; riskNorm: number; reachNorm: number; openGaps: number; directItems: number; downstreamItems: number;
  topTechniques: string[]; latest: { title: string; date: string; reportId: string } | null; quadrant: Quadrant; score: number;
  /** Items that name the component without threat evidence (not counted as activity). */
  mentions: number;
  contributions: { reportId: string; title: string; weight: number; kind: "direct" | "downstream"; relevance: number; ageDays: number }[];
};
export type Quadrant = "Act now" | "Watch" | "Critical but quiet" | "Low priority";
export const QUADRANT_ORDER: Quadrant[] = ["Act now", "Critical but quiet", "Watch", "Low priority"];
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length ? (s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2) : 0; };

/** Activity = Σ relevance × recency (half-life = window/2) × (1 direct | 0.3 downstream).
 * Only direct mappings with security evidence count (see threatComponents); downstream
 * context counts only when it propagates from such a component. */
export function computePriorities(d: DecisionData, opts: { window: Window; downstream: boolean; impact: ImpactMode }) {
  const half = (opts.window || 90) / 2;
  const maxRisk = Math.max(1e-9, ...d.comps.map((c) => c.risk_summary?.max_residual_risk ?? 0));
  const reach = new Map(d.comps.map((c) => [c.id, reachOf(c.id, d.edges, d.comps).size]));
  const maxReach = Math.max(1, ...reach.values());
  const rows: PriorityRow[] = d.comps.map((c) => {
    const contributions: PriorityRow["contributions"] = [];
    const techs = new Map<string, number>();
    let latest: PriorityRow["latest"] = null;
    let mentions = 0;
    for (const e of d.latest) {
      const date = d.dateOf(e.report_id); if (!inWindow(date, opts.window)) continue;
      const threat = threatComponents(e.validated);
      const named = e.validated.direct_components.some((x) => x.component_id === c.id && x.component_known !== false);
      const direct = named && threat.has(c.id);
      if (named && !direct) mentions++;
      const down = !direct && opts.downstream && e.propagation.some((p) => p.component_id === c.id && threat.has(p.from_component_id));
      if (!direct && !down) continue;
      const ageDays = Math.max(0, (Date.now() - Date.parse(date)) / 86400e3);
      const rel = d.relevanceOf(e.report_id);
      const weight = rel * Math.pow(0.5, ageDays / half) * (direct ? 1 : 0.3);
      const title = d.reportMap.get(e.report_id)?.title ?? "";
      contributions.push({ reportId: e.report_id, title, weight, kind: direct ? "direct" : "downstream", relevance: rel, ageDays });
      if (direct) for (const t of e.validated.ttps) if (!t.component_ids?.length || t.component_ids.includes(c.id)) techs.set(t.id, (techs.get(t.id) ?? 0) + 1);
      if (!latest || date > latest.date) latest = { title, date, reportId: e.report_id };
    }
    const openGaps = new Set(d.gaps.filter((g) => g.component_id === c.id && !g.low_confidence && g.review !== "reject" && (g.novelty === "NEW_FOR_COMPONENT" || g.novelty === "NEW_TO_MODEL") && inWindow(d.dateOf(g.report.id), opts.window)).map((g) => `${g.ttp.framework}|${g.ttp.id}`)).size;
    const risk = c.risk_summary?.max_residual_risk ?? 0, r = reach.get(c.id) ?? 0;
    const riskNorm = risk / maxRisk, reachNorm = r / maxReach;
    const impact = opts.impact === "risk" ? riskNorm : opts.impact === "reach" ? reachNorm : (riskNorm + reachNorm) / 2;
    return { c, activity: contributions.reduce((n, x) => n + x.weight, 0), impact, risk, reach: r, riskNorm, reachNorm, openGaps, directItems: contributions.filter((x) => x.kind === "direct").length, downstreamItems: contributions.filter((x) => x.kind === "downstream").length,
      topTechniques: [...techs.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map((x) => x[0]), latest, mentions, quadrant: "Low priority", score: 0, contributions: contributions.sort((a, b) => b.weight - a.weight) };
  });
  const mx = median(rows.map((r) => r.impact)), my = median(rows.map((r) => r.activity));
  const maxA = Math.max(1e-9, ...rows.map((r) => r.activity));
  for (const r of rows) {
    const hi = r.activity > my && r.activity > 0, right = r.impact >= mx && r.impact > 0;
    r.quadrant = hi && right ? "Act now" : hi ? "Watch" : right ? "Critical but quiet" : "Low priority";
    r.score = (4 - QUADRANT_ORDER.indexOf(r.quadrant)) * 10 + (r.activity / maxA + r.impact) * 2 + r.openGaps * 0.1;
  }
  return { rows: rows.sort((a, b) => b.score - a.score), medianImpact: mx, medianActivity: my };
}

// ---------- coverage ----------
export type CellState = "covered" | "gap" | "quiet" | "equivalent" | "none";
export type CellItem = { reportId: string; title: string; date: string; components: string[] };
export type Cell = { tech: KbTech; state: CellState; count: number; components: string[]; latest: { title: string; date: string; reportId: string } | null; legacy: string[]; accepted: boolean; baselineComps: string[]; /** News items behind the cell, newest first. */ items: CellItem[] };
export type Scope = { kind: "all" } | { kind: "layer"; value: string } | { kind: "group"; value: string } | { kind: "component"; value: string };
export const scopeComps = (d: DecisionData, s: Scope) => new Set(d.comps.filter((c) => s.kind === "all" || (s.kind === "layer" ? c.layer === s.value : s.kind === "group" ? c.category === s.value : c.id === s.value)).map((c) => c.id));

/** Legacy ids mapped to each current id via crosswalk. */
export function legacyIndex(cw: CrosswalkRow[]) {
  const m = new Map<string, string[]>();
  for (const c of cw) if (c.new_id) m.set(`${c.framework}|${c.new_id}`, [...(m.get(`${c.framework}|${c.new_id}`) ?? []), c.old_id]);
  return m;
}

export function computeCoverage(d: DecisionData, framework: string, scope: Scope, window: Window, acceptedOnly: boolean) {
  const sc = scopeComps(d, scope);
  const legacy = legacyIndex(d.crosswalk);
  const parent = (id: string) => id.replace(/\.\d{3}$/, "");
  const acceptedKeys = new Set(d.gaps.filter((g) => g.review === "accept").map((g) => `${g.extraction_id}|${g.component_id}|${g.ttp.framework}|${g.ttp.id}`));
  const seen = new Map<string, { count: Set<string>; comps: Set<string>; latest: Cell["latest"]; equivalent: boolean; modelled: boolean; gap: boolean; accepted: boolean; items: Map<string, { title: string; date: string; comps: Set<string> }> }>();
  for (const f of d.findings) {
    if (!sc.has(f.component_id)) continue;
    const date = d.dateOf(f.report_id); if (!inWindow(date, window)) continue;
    const canon = d.nov.resolve(f.ttp.framework, f.ttp.id).canonical.split("|")[1] ?? f.ttp.id;
    if (f.ttp.framework !== framework) continue;
    const key = parent(canon);
    const s = seen.get(key) ?? { count: new Set(), comps: new Set(), latest: null, equivalent: false, modelled: false, gap: false, accepted: false, items: new Map() };
    s.count.add(f.report_id); s.comps.add(f.component_id);
    if (f.novelty === "ALREADY_MODELLED") s.modelled = true; else if (f.novelty === "COVERED_BY_EQUIVALENT") s.equivalent = true; else s.gap = true;
    if (acceptedKeys.has(`${f.extraction_id}|${f.component_id}|${f.ttp.framework}|${f.ttp.id}`)) s.accepted = true;
    const title = d.reportMap.get(f.report_id)?.title ?? "";
    if (!s.latest || date > s.latest.date) s.latest = { title, date, reportId: f.report_id };
    const it = s.items.get(f.report_id) ?? { title, date, comps: new Set<string>() };
    it.comps.add(f.component_id); s.items.set(f.report_id, it);
    seen.set(key, s);
  }
  const techs = d.kb.filter((k) => k.framework === framework && !k.is_subtechnique && !k.deprecated);
  const cells: Cell[] = techs.map((t) => {
    const s = seen.get(t.technique_id);
    const bm = d.nov.idx.get(`${framework}|${t.technique_id}`);
    const baselineComps = bm ? [...bm.keys()].filter((c) => sc.has(c)) : [];
    const inBaseline = baselineComps.length > 0;
    let state: CellState = "none";
    if (s) state = inBaseline || s.modelled ? "covered" : s.equivalent ? "equivalent" : "gap";
    else if (inBaseline) state = "quiet";
    if (acceptedOnly && state === "gap" && !s?.accepted) state = "none";
    return { tech: t, state, count: s?.count.size ?? 0, components: [...(s?.comps ?? [])], latest: s?.latest ?? null, legacy: legacy.get(`${framework}|${t.technique_id}`) ?? [], accepted: !!s?.accepted, baselineComps,
      items: [...(s?.items ?? new Map()).entries()].map(([reportId, v]) => ({ reportId, title: v.title, date: v.date, components: [...v.comps] })).sort((a, b) => b.date.localeCompare(a.date)) };
  });
  const order = TACTIC_ORDER[framework] ?? [];
  const tactics = [...new Set(techs.flatMap((t) => t.tactics))].sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99) || a.localeCompare(b));
  return { cells, tactics };
}

// ---------- timeline ----------
export type EventType = "intel" | "gap" | "review" | "kb";
export type TimelineEvent = { type: EventType; date: string; title: string; detail: string; reportId?: string };
export function timelineFor(d: DecisionData, entity: { component?: string; technique?: { framework: string; id: string } }): TimelineEvent[] {
  const ev: TimelineEvent[] = [];
  const matchT = (fw: string, id: string) => !entity.technique || (fw === entity.technique.framework && d.nov.resolve(fw, id).canonical === d.nov.resolve(entity.technique.framework, entity.technique.id).canonical);
  for (const e of d.latest) {
    const r = d.reportMap.get(e.report_id); if (!r) continue;
    const comps = e.validated.direct_components.filter((x) => x.component_known !== false).map((x) => x.component_id);
    const ttps = e.validated.ttps.filter((t) => matchT(t.framework, t.id));
    if (entity.component && !comps.includes(entity.component)) continue;
    if (entity.technique && !ttps.length) continue;
    ev.push({ type: "intel", date: d.dateOf(e.report_id), title: r.title, detail: entity.component ? `Mapped directly · ${ttps.length} techniques` : `Seen on ${comps.join(", ") || "no component"}`, reportId: r.id });
  }
  const gseen = new Set<string>();
  for (const g of d.gaps) {
    if (entity.component && g.component_id !== entity.component) continue;
    if (!matchT(g.ttp.framework, g.ttp.id) || g.novelty === "ALREADY_MODELLED" || g.novelty === "COVERED_BY_EQUIVALENT" || g.low_confidence) continue;
    const k = `${g.component_id}|${g.ttp.id}`; if (gseen.has(k)) continue; gseen.add(k);
    const ex = d.latest.find((x) => x.id === g.extraction_id);
    ev.push({ type: "gap", date: ex?.created_at ?? d.dateOf(g.report.id), title: `Gap found: ${g.ttp.id} on ${g.component_id}`, detail: g.report.title, reportId: g.report.id });
  }
  for (const r of d.reviews as (Review & { updated_at?: string; created_at?: string })[]) {
    const ok = r.mapping_type === "ttp" ? (() => { const [fw, id] = [r.mapping_key.split("|")[0]!, r.mapping_key.split("|").slice(1).join("|")]; return matchT(fw, id) && (!entity.component || d.latest.find((x) => x.id === r.extraction_id)?.validated.direct_components.some((c) => c.component_id === entity.component)); })()
      : r.mapping_type === "direct_component" ? (!entity.component || r.mapping_key === entity.component) && (!entity.technique || !!d.latest.find((x) => x.id === r.extraction_id)?.validated.ttps.some((t) => matchT(t.framework, t.id))) : false;
    if (!ok || !d.reportMap.has(r.report_id)) continue;
    ev.push({ type: "review", date: r.updated_at ?? r.created_at ?? "", title: `Review ${r.decision === "accept" ? "accepted" : r.decision === "reject" ? "rejected" : r.decision}: ${r.mapping_key.replace("|", " ")}`, detail: d.reportMap.get(r.report_id)?.title ?? "", reportId: r.report_id });
  }
  for (const k of d.kbSync) if (!entity.technique || k.framework === entity.technique.framework) ev.push({ type: "kb", date: k.synced_at, title: `Knowledge base synced: ${k.framework} ${k.kb_version}`, detail: `${k.technique_count} techniques` });
  if (entity.technique) for (const c of d.crosswalk) if (c.framework === entity.technique.framework && (c.new_id === entity.technique.id || c.old_id === entity.technique.id)) ev.push({ type: "kb", date: (c as CrosswalkRow & { synced_at?: string }).synced_at ?? "", title: `${c.old_id} ${c.relation} ${c.new_id}`, detail: `${c.old_name} → ${c.new_name}` });
  return ev.filter((e) => e.date).sort((a, b) => b.date.localeCompare(a.date));
}

// ---------- "Why?" ----------
export type WhyLine = { label: string; text: string };
export function whyComponent(e: ExtractionRow, componentId: string): WhyLine[] {
  const d = e.validated.direct_components.find((x) => x.component_id === componentId);
  if (!d) return [{ label: "Link", text: "Could be affected: it depends on a part the news names. Worked out from the ship design, not from the article." }];
  return [
    { label: "Link", text: `The article names this part, confidence ${Math.round(d.confidence * 100)}%${d.confidence < 0.6 ? " (low, so not counted in gaps by default)" : ""}.` },
    { label: "Quote", text: d.evidence_text || "—" }, { label: "Quote check", text: d.evidence_verified ? "Found word for word in the article." : "Not found word for word in the article." },
    { label: "AI reasoning", text: d.rationale || "—" },
  ];
}
export function whyTechnique(t: ExtractionRow["validated"]["ttps"][number], componentId?: string): WhyLine[] {
  const ev = (componentId && t.evidence_by_component?.[componentId]) || t.evidence_sentences || [t.evidence_text];
  return [
    { label: "How it was found", text: t.mapping_type === "inferred" ? "Inferred by AI: the article describes the behaviour without naming the technique." : "Stated: the article names or clearly describes this technique." },
    { label: "Quote", text: ev.filter(Boolean).join(" … ") || "—" },
    { label: "Checks", text: `${t.status === "VALID" ? "Confirmed in MITRE" : t.status ? `MITRE check: ${t.status.toLowerCase().replace(/_/g, " ")}` : "Not checked"}${t.official_name ? ` · official name “${t.official_name}”` : ""}${t.evidence_verified ? " · quote found in the article" : " · quote not found word for word"}` },
    { label: "AI reasoning", text: t.rationale || "—" },
  ];
}
export function whyGap(f: NoveltyFinding | GapFinding, d: Pick<DecisionData, "nov">): WhyLine[] {
  const canon = d.nov.resolve(f.ttp.framework, f.ttp.id);
  const modelledOn = [...(d.nov.idx.get(canon.canonical)?.keys() ?? [])];
  const lines: WhyLine[] = [{ label: "Compared", text: `${f.ttp.framework} ${f.ttp.id}${canon.legacy ? ` (current id ${canon.canonical.split("|")[1]})` : ""} on part ${f.component_id} with the reference threat model.` }];
  if (f.legacy_id) lines.push({ label: "Older id", text: `The reference threat model uses the older id ${f.legacy_id}.` });
  if (f.known) lines.push({ label: "In the reference threat model", text: `${f.known.threat_id} on ${f.known.component_id} · ${f.known.records} risk entr${f.known.records === 1 ? "y" : "ies"} · highest remaining risk ${f.known.max_residual_risk ?? "—"} · ${f.known.consequence}` });
  if (f.novelty === "NEW_FOR_COMPONENT") lines.push({ label: "The reference threat model", text: modelledOn.length ? `Expects this technique on ${modelledOn.join(", ")}, but not on ${f.component_id}.` : `Expects a similar technique elsewhere, but not on ${f.component_id}.` });
  if (f.novelty === "NEW_TO_MODEL") lines.push({ label: "The reference threat model", text: "Does not list this technique for any part of the ship." });
  if (f.equivalent_ids?.length) lines.push({ label: "Similar techniques checked", text: `ATT&CK ICS ${f.equivalent_ids.join(", ")}${f.covered_by ? ` — ${f.covered_by} is expected here` : " — none expected for this part"}.` });
  lines.push({ label: "Confidence", text: `${Math.round(f.confidence * 100)}%${f.low_confidence ? " (low, so not counted by default)" : ""}` });
  return lines;
}
export function whyPriority(r: PriorityRow, impact: ImpactMode, med: { medianImpact: number; medianActivity: number }): WhyLine[] {
  return [
    { label: "Quadrant", text: `${r.quadrant}: activity ${r.activity.toFixed(2)} vs median ${med.medianActivity.toFixed(2)}; impact ${r.impact.toFixed(2)} vs median ${med.medianImpact.toFixed(2)}.` },
    { label: "Impact", text: `${impact === "risk" ? "Highest risk in the reference threat model" : impact === "reach" ? "Parts that depend on it" : "Risk and dependent parts combined"} — risk ${r.risk.toFixed(2)} (${(r.riskNorm * 100).toFixed(0)}%), ${r.reach} dependent part${r.reach === 1 ? "" : "s"} (${(r.reachNorm * 100).toFixed(0)}%).` },
    { label: "Activity", text: r.contributions.length ? r.contributions.slice(0, 4).map((c) => `${c.title.slice(0, 60)} (${c.kind === "direct" ? "names this part" : "about a part it depends on"}, relevance ${Math.round(c.relevance * 100)}%, ${Math.round(c.ageDays)} d old)`).join("; ") : "No mapped intel in this window." },
    { label: "New attack paths", text: `${r.openGaps} gap${r.openGaps === 1 ? "" : "s"} for this part (dismissed ones not counted).` },
    ...(r.mentions ? [{ label: "Not counted", text: `${r.mentions} item(s) mention this part without describing an attack or vulnerability on it.` }] : []),
  ];
}

export const LAYER_COLOR: Record<string, string> = { "Layer 1": "var(--layer-1)", "Layer 2": "var(--layer-2)", "Layer 3": "var(--layer-3)" };
export type { Report };
