import { noveltyFindings, techniqueQualifies, type NoveltyFinding } from "./analysis";
import type { ExtractionRow, Report, Review } from "./data";
import { latestByReport } from "./extractionRows";
import type { buildNoveltyIndex, makeResolver, EquivRow } from "./analysis";

type NoveltyData = { idx: ReturnType<typeof buildNoveltyIndex>["idx"]; resolve: ReturnType<typeof makeResolver>; equiv: EquivRow[] };
export type GapFinding = NoveltyFinding & { report: Report; extraction_id: string; review: string };

/** NGA navigational warnings ("GPS unreliable in vicinity…") are usually planned tests: a GNSS interference
 * event signal, not technique evidence — unless the text explicitly says jamming or spoofing. */
export function isNavWarningSignal(r: Pick<Report, "source" | "title" | "content">): boolean {
  const src = `${r.source ?? ""}`; const text = `${r.title} ${r.content ?? ""}`;
  return /\bNGA\b|navigational warning|NAVAREA|HYDROPAC|HYDROLANT/i.test(`${src} ${r.title}`) && !/jamm|spoof/i.test(text);
}

export function collectGapFindings(extractions: ExtractionRow[], reports: Report[], reviews: Review[], nov: NoveltyData, includeLowConfidence = false, includeNavSignals = false): GapFinding[] {
  const byId = new Map(reports.map((r) => [r.id, r]));
  const byExtraction = new Map<string, Review[]>();
  for (const r of reviews) byExtraction.set(r.extraction_id, [...(byExtraction.get(r.extraction_id) ?? []), r]);
  return [...latestByReport(extractions).values()].flatMap((e) => {
    const report = byId.get(e.report_id);
    const mine = byExtraction.get(e.id) ?? [];
    if (!report) return [];
    if (!includeNavSignals && isNavWarningSignal(report)) return [];
    return noveltyFindings(e.validated, [], nov.idx, nov.resolve, nov.equiv, includeLowConfidence).map((f) => {
      const decisions = mine.filter((r) => ((r.mapping_type === "ttp" && r.mapping_key === `${f.ttp.framework}|${f.ttp.id}`) || (r.mapping_type === "direct_component" && r.mapping_key === f.component_id)));
      const rejected = decisions.some((r) => r.decision === "reject" || (r.decision === "correct" && r.corrected_component_id !== f.component_id));
      // Accepting a TTP identifies the technique, not its target: both decisions are needed for an accepted pair.
      const accepted = ["ttp", "direct_component"].every((type) => decisions.some((r) => r.mapping_type === type && r.decision === "accept"));
      return { ...f, report, extraction_id: e.id, review: rejected ? "reject" : accepted ? "accept" : "pending" };
    });
  });
}

/** candidate: a qualified finding awaiting analyst review. confirmed: an analyst accepted both technique and component.
 * dismissed: rejected. not_counted: low confidence, context-only or already covered, so not a gap at all.
 * Findings only exist for techniques that passed validation, so invalid evidence can never become a confirmed gap. */
export type GapStatus = "candidate" | "confirmed" | "dismissed" | "not_counted";
export function gapStatus(f: Pick<GapFinding, "low_confidence" | "context_only" | "novelty" | "review" | "ttp">): GapStatus {
  if (f.low_confidence || f.context_only || !["NEW_FOR_COMPONENT", "NEW_TO_MODEL"].includes(f.novelty) || !techniqueQualifies(f.ttp)) return "not_counted";
  return f.review === "reject" ? "dismissed" : f.review === "accept" ? "confirmed" : "candidate";
}

export function summarizeGaps(findings: GapFinding[]) {
  const groups = new Map<string, GapFinding[]>();
  for (const f of findings) {
    if (f.low_confidence || f.context_only || f.review === "reject" || !["NEW_FOR_COMPONENT", "NEW_TO_MODEL"].includes(f.novelty)) continue;
    const key = `${f.component_id}|${f.ttp.framework}|${f.ttp.id}`;
    groups.set(key, [...(groups.get(key) ?? []), f]);
  }
  return { findings: [...groups.values()].reduce((n, g) => n + g.length, 0), total: groups.size, newForComponent: [...groups.values()].filter((g) => g.some((f) => f.novelty === "NEW_FOR_COMPONENT")).length,
    newToModel: [...groups.values()].filter((g) => !g.some((f) => f.novelty === "NEW_FOR_COMPONENT")).length,
    accepted: [...groups.values()].filter((g) => g.some((f) => f.review === "accept")).length };
}
export const gapKey = (f: Pick<GapFinding, "component_id" | "ttp">) => `${f.component_id}|${f.ttp.framework}|${f.ttp.id}`;
export const SUGGEST_MIN_CONFIDENCE = 0.75;
export const SUGGEST_MIN_SOURCES = 2;

/** Where a report came from, so two copies of one article from the same outlet count once. */
function outlet(r: Pick<Report, "source" | "url">): string {
  const s = (r.source ?? "").trim().toLowerCase();
  if (s) return s;
  try { return new URL(r.url ?? "").hostname.replace(/^www\./, ""); } catch { return ""; }
}

/** The gaps worth a decision first: a real attack or vulnerability (not advice or a what-if), at least
 * 75% confident, reported by at least two independent outlets, and not dismissed. Value: number of outlets. */
export function suggestedGaps(findings: GapFinding[]): Map<string, number> {
  const groups = new Map<string, GapFinding[]>();
  for (const f of findings) if (["NEW_FOR_COMPONENT", "NEW_TO_MODEL"].includes(f.novelty)) groups.set(gapKey(f), [...(groups.get(gapKey(f)) ?? []), f]);
  const out = new Map<string, number>();
  for (const [k, g] of groups) {
    if (g.some((f) => f.review === "reject")) continue;
    const strong = g.filter((f) => !f.context_only && !f.low_confidence && f.confidence >= SUGGEST_MIN_CONFIDENCE);
    const n = new Set(strong.map((f) => outlet(f.report)).filter(Boolean)).size;
    if (n >= SUGGEST_MIN_SOURCES) out.set(k, n);
  }
  return out;
}

/** A suggestion is a group of qualifying reports. Other rows with the same key stay in the full view. */
export function suggestedEvidence(f: GapFinding, suggested: ReadonlyMap<string, number>) {
  return suggested.has(gapKey(f)) && !f.context_only && !f.low_confidence && f.review !== "reject"
    && f.confidence >= SUGGEST_MIN_CONFIDENCE && ["NEW_FOR_COMPONENT", "NEW_TO_MODEL"].includes(f.novelty);
}

/** Reviews are stored per technique and component. Preview indirect effects before writing either one. */
export function relatedReviewChanges(all: GapFinding[], selected: GapFinding[], reviews: Review[], decision: string) {
  const technique = (f: GapFinding) => `${f.ttp.framework}|${f.ttp.id}`;
  const componentKey = (f: GapFinding) => `${f.extraction_id}|direct_component|${f.component_id}`;
  const techniqueKey = (f: GapFinding) => `${f.extraction_id}|ttp|${technique(f)}`;
  const accepted = new Map(reviews.map(r => [`${r.extraction_id}|${r.mapping_type}|${r.mapping_key}`, r]));
  const keys = new Set(selected.flatMap(f => [componentKey(f), techniqueKey(f)]));
  const affected = new Set(selected.map(f => `${f.extraction_id}|${gapKey(f)}`));
  return all.filter(f => {
    if (f.context_only || affected.has(`${f.extraction_id}|${gapKey(f)}`)) return false;
    const pair = [componentKey(f), techniqueKey(f)];
    if (!pair.some(k => keys.has(k))) return false;
    const values = pair.map(k => {
      if (keys.has(k)) return decision;
      const r = accepted.get(k);
      return r?.decision === "correct" && r.corrected_component_id !== f.component_id ? "reject" : r?.decision;
    });
    const next = values.includes("reject") ? "reject" : values.every(d => d === "accept") ? "accept" : "pending";
    return next !== f.review;
  });
}
