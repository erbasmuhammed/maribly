import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { fetchComponents, refreshExtractions, fetchReportsLite, fetchReviews, latestByReport, type ExtractionRow, type Report, type Review } from "./data";
import { memoByRefs, timed } from "./memo";
import { fetchFeedItems, fetchSources, type FeedItem, type FeedSource, fetchRejectedItems } from "./feedData";
import { collectGapFindings, type GapFinding } from "./gapSummary";
import { useNovelty } from "./useNovelty";
import type { Component } from "./analysis";
import { integrationLag, liveness, type Liveness } from "./feed";

/** Fallback when no short name is stored: keep slash-joined acronyms ("GNSS / GPS Receiver" → "GNSS/GPS"). */
export function shortName(name: string) {
  const m = /^([A-Z0-9]+(?:\s*\/\s*[A-Z0-9]+)*)\b/.exec(name);
  return m && m[1]!.length >= 2 ? m[1]!.replace(/\s*\/\s*/g, "/") : name.split(/\s+/).slice(0, 2).join(" ");
}

/** Stable empty list, so the shared build is reused while a query is still loading. */
const EMPTY: never[] = [];

export type FeedCard = {
  item: FeedItem; source: FeedSource | undefined; ext: ExtractionRow | undefined;
  direct: { id: string; name: string; short: string; layer: string; confidence: number }[];
  ttps: { framework: string; id: string; name: string }[]; cves: string[];
  downstream: string[]; actors: string[]; malware: string[]; tech: string[]; evidence: string; kev: string[]; lag: number | null; manual: boolean; live: Liveness; text: string;
  gaps: GapFinding[]; newToModel: number; newForComponent: number; maxRisk: number; priority: number; date: string;
};

type Nov = ReturnType<typeof useNovelty>;
export const reportGaps = memoByRefs((ex: ExtractionRow[], reports: Report[], reviews: Review[], nov: Nov) =>
  nov ? timed("feed:gaps", () => collectGapFindings(ex, reports, reviews, nov)) : []);
/** One shared build for every component that reads the feed (see memoByRefs). */
const assembleCards = (itemsData: FeedItem[], sourcesData: FeedSource[], exData: ExtractionRow[], reportsData: Report[], rvData: Review[], compsData: Component[], nov: Nov): FeedCard[] => timed("feed:cards", () => {
    const latest = latestByReport(exData);
    const compMap = new Map((compsData).map((c) => [c.id, c] as [string, Component]));
    const riskMax = Math.max(1, ...(compsData).map((c) => c.risk_summary?.max_residual_risk ?? 0));
    const gaps = nov ? reportGaps(exData, reportsData, rvData, nov) : EMPTY;
    const gapsByReport = new Map<string, GapFinding[]>();
    for (const f of gaps) if (f.review !== "reject") {
      const group = gapsByReport.get(f.report.id);
      if (group) group.push(f);
      else gapsByReport.set(f.report.id, [f]);
    }
    const sourceById = new Map(sourcesData.map((s) => [s.id, s]));
    const kevSrc = new Set((sourcesData).filter((s) => s.kind === "cisa_kev").map((s) => s.id));
    const kevSet = new Set<string>();
    (itemsData).forEach((i) => { if (kevSrc.has(i.source_id)) (`${i.title} ${i.summary}`.match(/CVE-\d{4}-\d{4,}/gi) ?? []).forEach((c) => kevSet.add(c.toUpperCase())); });
    return (itemsData).map((item): FeedCard => {
      const e = item.report_id ? latest.get(item.report_id) : undefined;
      const direct = (e?.validated.direct_components ?? []).filter((d) => d.component_known).map((d) => {
        const c = compMap.get(d.component_id);
        return { id: d.component_id, name: c?.name ?? d.component_id, short: c?.short_name || shortName(c?.name ?? d.component_id), layer: c?.layer ?? "", confidence: d.confidence };
      });
      const g = (item.report_id ? gapsByReport.get(item.report_id) : undefined) ?? [];
      const newToModel = new Set(g.filter((f) => f.novelty === "NEW_TO_MODEL").map((f) => `${f.component_id}|${f.ttp.id}`)).size;
      const newForComponent = new Set(g.filter((f) => f.novelty === "NEW_FOR_COMPONENT").map((f) => `${f.component_id}|${f.ttp.id}`)).size;
      const maxRisk = Math.max(0, ...direct.map((d) => compMap.get(d.id)?.risk_summary?.max_residual_risk ?? 0)) / riskMax;
      const rel = item.relevance ?? 0;
      const gapFactor = newToModel + newForComponent > 0 ? 1 : 0.4;
      const source = sourceById.get(item.source_id);
      return {
        item, source, ext: e, direct,
        ttps: (e?.validated.ttps ?? []).map((t) => ({ framework: t.framework, id: t.id, name: t.official_name ?? t.name })),
        cves: (e?.validated.cves ?? []).map((c) => c.id), gaps: g,
        downstream: [...new Set((e?.propagation ?? []).map((p) => p.component_id))].filter((id) => !direct.some((d) => d.id === id)),
        actors: (e?.validated.threat_actors ?? []).map((x) => x.name), malware: (e?.validated.malware ?? []).map((x) => x.name), tech: (e?.validated.affected_technologies ?? []).map((x) => x.name),
        evidence: [...(e?.validated.ttps ?? []), ...(e?.validated.cves ?? []), ...(e?.validated.direct_components ?? [])].map((x) => x.evidence_text).join(" "),
        kev: [...new Set([...(e?.validated.cves ?? []).map((c) => c.id.toUpperCase()), ...((kevSrc.has(item.source_id) ? item.title.match(/CVE-\d{4}-\d{4,}/gi) : null) ?? []).map((c) => c.toUpperCase())])].filter((c) => kevSet.has(c)),
        lag: integrationLag(item, source?.kind), manual: source?.kind === "manual", live: liveness(item, source), text: `${item.title}\n${item.summary}\n${item.ai_summary ?? ""}`.toLowerCase(), newToModel, newForComponent, maxRisk,
        priority: rel * gapFactor * (0.3 + 0.7 * maxRisk), date: item.published_at ?? item.fetched_at,
      };
    });
});
// Preview renders must not evict the complete feed used by the rest of the shell.
const buildCards = memoByRefs(assembleCards);
const buildPreview = memoByRefs(assembleCards);

/** Isolated preview only. No risk, coverage or propagation is displayed for the sample. */
export function recentCards(items:FeedItem[], sources:FeedSource[], recent:ExtractionRow[], components:Component[]){
  return buildPreview(items,sources,recent,EMPTY,EMPTY,components,null);
}

/** `rejected` also loads rejected and duplicate items (owner views that list them); every other page needs only the
 * items in or through the pipeline. Both lists share the "feed_items" key prefix, so invalidating it refreshes both. */
export function useFeed(opts: { rejected?: boolean; passive?: boolean } = {}) {
  const cache=useQueryClient();
  // Passive observers (the toolbar and watchlist) reuse an active screen's
  // live data without making every settings or reference page load the archive.
  const enabled = !opts.passive;
  const items = useQuery({ enabled, queryKey: ["feed_items"], queryFn: fetchFeedItems });
  const rejected = useQuery({ queryKey: ["feed_items", "rejected"], queryFn: fetchRejectedItems, enabled: !!opts.rejected });
  const all = useMemo(() => (opts.rejected && rejected.data ? [...(items.data ?? EMPTY), ...rejected.data].sort((x, y) => y.fetched_at.localeCompare(x.fetched_at)) : items.data ?? EMPTY), [opts.rejected, items.data, rejected.data]);
  const ex = useQuery({ enabled, queryKey: ["extractions"], queryFn: ()=>refreshExtractions(cache.getQueryData<ExtractionRow[]>(["extractions"])) });
  const sources = useQuery({ enabled, queryKey: ["feed_sources"], queryFn: fetchSources });
  const comps = useQuery({ queryKey: ["components"], queryFn: fetchComponents });
  const readerLoading = ex.isPending || comps.isPending;
  const waiting = items.isPending || sources.isPending || readerLoading;
  // Only begin the model comparison once the reader inputs are available.
  // Dedicated analysis screens may still request these same keys immediately.
  const compare = enabled && !waiting;
  const reports = useQuery({ enabled: compare, queryKey: ["reports"], queryFn: fetchReportsLite });
  const rv = useQuery({ enabled: compare, queryKey: ["reviews"], queryFn: fetchReviews });
  const nov = useNovelty(compare);
  const comparison = reports.data && rv.data && ex.data && nov ? nov : null;
  const modelReports = comparison ? reports.data ?? EMPTY : EMPTY;
  const modelReviews = comparison ? rv.data ?? EMPTY : EMPTY;
  const cards = useMemo(() => waiting ? EMPTY : buildCards(all, sources.data ?? EMPTY, ex.data ?? EMPTY, modelReports, modelReviews, comps.data ?? EMPTY, comparison), [waiting, all, sources.data, ex.data, modelReports, modelReviews, comps.data, comparison]);
  const findings = reportGaps(ex.data ?? EMPTY, modelReports, modelReviews, comparison);
  return { cards, findings, readerLoading, sources: sources.data ?? [], components: comps.data ?? [], loading: waiting || (!!opts.rejected && rejected.isLoading),
    /** Extractions, reviews, components and the baseline index (what ship-part and gap counts need) still loading. */
    analysisLoading: waiting || reports.isPending || rv.isPending || !nov, loadedAt: items.dataUpdatedAt, error: items.error ?? sources.error ?? ex.error ?? reports.error ?? rv.error ?? comps.error, refetch: () => Promise.all([items.refetch(),sources.refetch(),ex.refetch(),reports.refetch(),rv.refetch(),comps.refetch()]) };
}
