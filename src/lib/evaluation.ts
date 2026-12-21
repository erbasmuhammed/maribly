import { maritimeKeywordScore } from "./feed";

export type Gold = { item_id: string; relevant: boolean; components: string[]; techniques: string[] };
export type Prf = { tp: number; fp: number; fn: number; n: number; precision: number | null; recall: number | null; f1: number | null };

export function prf(tp: number, fp: number, fn: number, n: number): Prf {
  const precision = tp + fp ? tp / (tp + fp) : null;
  const recall = tp + fn ? tp / (tp + fn) : null;
  const denominator = 2 * tp + fp + fn;
  const f1 = denominator ? (2 * tp) / denominator : null;
  return { tp, fp, fn, n, precision, recall, f1 };
}
/** Binary relevance: each pair is [gold, predicted]. */
export function binaryPrf(pairs: [boolean, boolean][]) {
  let tp = 0, fp = 0, fn = 0;
  for (const [g, p] of pairs) { if (g && p) tp++; else if (!g && p) fp++; else if (g && !p) fn++; }
  return prf(tp, fp, fn, pairs.length);
}
/** Micro-averaged set matching over items: each entry is [gold set, predicted set]. n = number of items. */
export function setPrf(items: [string[], string[]][]) {
  let tp = 0, fp = 0, fn = 0;
  for (const [g, p] of items) {
    const G = new Set(g.map(norm)), P = new Set(p.map(norm));
    P.forEach((x) => (G.has(x) ? tp++ : fp++));
    G.forEach((x) => { if (!P.has(x)) fn++; });
  }
  return prf(tp, fp, fn, items.length);
}
const norm = (s: string) => s.trim().toUpperCase();

export type EvaluationItem = {
  id: string; title: string; summary: string; content: string | null; status: string;
  triage_model: string | null; triage_criterion: string | null; report_id: string | null;
};
export type EvaluationExtraction = {
  report_id: string;
  validated: { direct_components?: { component_id: string; confidence: number }[]; ttps?: { id: string }[] } | null;
};

/** A failed extraction can follow a positive triage; a failed triage is an abstention. */
export function triageDecision(item: EvaluationItem): boolean | null {
  if (!item.triage_model || item.triage_model === "manual") return null;
  if (["relevant", "extracting", "done"].includes(item.status)) return true;
  if (["not_relevant", "prefilter_rejected"].includes(item.status)) return false;
  if (item.status === "failed" && ["maritime", "technology", "shore"].includes(item.triage_criterion ?? "")) return true;
  return null;
}

/** Both systems use the same labelled inputs, including rejected items and missing outputs. */
export function evaluateGold(
  items: EvaluationItem[], ext: EvaluationExtraction[], labels: Gold[],
  comps: { id: string; name: string; short_name?: string | null }[], kb: { id: string; name: string }[],
) {
  const byId = new Map(items.map((i) => [i.id, i]));
  // Extractions arrive newest first and a report can have several versions: score the current (first) one.
  const extBy = new Map<string, EvaluationExtraction>();
  for (const e of ext) if (!extBy.has(e.report_id)) extBy.set(e.report_id, e);
  const tri: [boolean, boolean][] = [], triB: [boolean, boolean][] = [];
  const endTri: [boolean, boolean][] = [], endTriB: [boolean, boolean][] = [];
  const cp: [string[], string[]][] = [], cb: [string[], string[]][] = [];
  const tp: [string[], string[]][] = [], tb: [string[], string[]][] = [];
  const conditionalC: [string[], string[]][] = [], conditionalCB: [string[], string[]][] = [];
  const conditionalT: [string[], string[]][] = [], conditionalTB: [string[], string[]][] = [];
  let matched = 0, missingItems = 0, abstentions = 0, missingOutputs = 0;
  for (const g of labels) {
    const it = byId.get(g.item_id);
    if (!it) { missingItems++; continue; }
    matched++;
    const text = `${it.title}\n${it.content || it.summary}`;
    const decision = triageDecision(it);
    if (it.triage_model !== "manual") {
      endTri.push([g.relevant, decision === true]);
      endTriB.push([g.relevant, baselineRelevant(text)]);
      if (decision === null) abstentions++;
      else { tri.push([g.relevant, decision]); triB.push([g.relevant, baselineRelevant(text)]); }
    }
    const validated = it.report_id ? extBy.get(it.report_id)?.validated : null;
    if (!validated) missingOutputs++;
    const gc = g.relevant ? g.components : [], gt = g.relevant ? g.techniques : [];
    const pc = (validated?.direct_components ?? []).filter((d) => d.confidence >= 0.6).map((d) => d.component_id);
    const pt = (validated?.ttps ?? []).map((t) => t.id);
    const bc = baselineComponents(text, comps), bt = baselineTechniques(text, kb);
    cp.push([gc, pc]); cb.push([gc, bc]); tp.push([gt, pt]); tb.push([gt, bt]);
    if (validated) {
      conditionalC.push([gc, pc]); conditionalCB.push([gc, bc]);
      conditionalT.push([gt, pt]); conditionalTB.push([gt, bt]);
    }
  }
  return {
    rows: [
      { task: "Triage (decided items)", pipeline: binaryPrf(tri), baseline: binaryPrf(triB) },
      { task: "Relevance (end-to-end)", pipeline: binaryPrf(endTri), baseline: binaryPrf(endTriB) },
      { task: "Component mapping (end-to-end)", pipeline: setPrf(cp), baseline: setPrf(cb) },
      { task: "Technique extraction (end-to-end)", pipeline: setPrf(tp), baseline: setPrf(tb) },
      { task: "Component mapping (analysed only)", pipeline: setPrf(conditionalC), baseline: setPrf(conditionalCB) },
      { task: "Technique extraction (analysed only)", pipeline: setPrf(conditionalT), baseline: setPrf(conditionalTB) },
    ],
    labelled: labels.length, matched, missingItems, abstentions, missingOutputs,
  };
}

const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const has = (text: string, t: string) => new RegExp(`(^|[^A-Za-z0-9])${esc(t)}($|[^A-Za-z0-9])`, t === t.toUpperCase() ? "" : "i").test(text);

/** Keyword-only baselines (no AI). */
export const baselineRelevant = (text: string) => maritimeKeywordScore(text).maritime > 0;
export function baselineComponents(text: string, comps: { id: string; name: string; short_name?: string | null }[]) {
  return comps.filter((c) => [c.name, ...String(c.short_name ?? "").split("/")].map((x) => x.trim()).filter((x) => x.length >= 3).some((t) => has(text, t))).map((c) => c.id);
}
export function baselineTechniques(text: string, kb: { id: string; name: string }[]) {
  const ids = new Set((text.match(/\b(T\d{4}(?:\.\d{3})?|AML\.T\d{4}(?:\.\d{3})?|TID-\d{3})\b/g) ?? []).map(norm));
  for (const k of kb) if (k.name.length >= 10 && has(text, k.name)) ids.add(norm(k.id));
  return [...ids];
}
