import { ResetFilters } from "@/components/WorkspaceDesign";
import { canExport } from "@/lib/accessMode";
import { useT } from "@/lib/i18n";
import { csvCell } from "@/lib/csvSafe";
import { PageHeader } from "@/components/PageHeader";
import { PageGuide } from "@/components/PageGuide";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Download, SearchCheck } from "lucide-react";
import { fetchComponents, fetchExtractions, fetchReportsLite, fetchReviews, latestByReport } from "@/lib/data";
import { type Novelty } from "@/lib/analysis";
import { suggestedEvidence, collectGapFindings, gapKey, suggestedGaps, summarizeGaps, SUGGEST_MIN_CONFIDENCE, SUGGEST_MIN_SOURCES } from "@/lib/gapSummary";
import { useNovelty } from "@/lib/useNovelty";
import { NoveltyBadge, NOVELTY_LABEL } from "@/components/Novelty";
import { Badge, EmptyState, Mono, Skeleton } from "@/components/Flag";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { download } from "@/lib/download";
import { GapReviewList } from "@/components/GapReviewList";
import { ModelAdditions } from "@/components/ModelAdditions";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SlidersHorizontal, Sparkles } from "lucide-react";
import { ColorLegend } from "@/components/ColorLegend";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/gaps")({
  head: () => ({
    meta: [
      { title: "Model comparison — Maribly" },
      { name: "description", content: "Attack techniques in the news that the reference threat model does not yet expect, per part of the ship." },
      { property: "og:title", content: "Model comparison — Maribly" },
      { property: "og:description", content: "Attack techniques in the news that the reference threat model does not yet expect, per part of the ship." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch:(s:Record<string,unknown>):{component?:string}=>typeof s["component"]==="string"&&/^\d+(?:\.\d+){1,3}$/.test(s["component"])?{component:s["component"]}:{},
  component: Gaps,
});

type Row = { finding: (ReturnType<typeof collectGapFindings>)[number]; key: string; component_id: string; component: string; kind: string; confidence: number; technique: string; name: string; framework: string; baseline_id: string; equivalent: string; novelty: Novelty; report_id: string; report: string; evidence: string; evidence_type: string; review: string };

function Gaps() {
  const {component}=Route.useSearch();
  const t=useT();
  const comps = useQuery({ queryKey: ["components"], queryFn: fetchComponents });
  const reports = useQuery({ queryKey: ["reports"], queryFn: fetchReportsLite });
  const ex = useQuery({ queryKey: ["extractions"], queryFn: fetchExtractions });
  const reviews = useQuery({ queryKey: ["reviews"], queryFn: fetchReviews });
  const nov = useNovelty();
  const [filterS, setFilter] = useState<Novelty | "ALL_GAPS" | "SUGGESTED" | null>(null);
  const [includeLowConfidence, setIncludeLowConfidence] = useState(false);
  const [includeNav, setIncludeNav] = useState(false); const [only, setOnly] = useState(false); const [grouped, setGrouped] = useState(false);
  const [tab, setTab] = useState("direct"); const [showContext, setShowContext] = useState(false);
  const findings = useMemo(() => nov ? collectGapFindings(ex.data ?? [], reports.data ?? [], reviews.data ?? [], nov, includeLowConfidence, includeNav).filter(f=>!component||component===f.component_id) : [], [component,nov, ex.data, reports.data, reviews.data, includeLowConfidence, includeNav]);
  const summary = useMemo(() => summarizeGaps(findings), [findings]);
  // Suggested gaps come first when there are any; everything else stays one click away.
  const suggested = useMemo(() => suggestedGaps(findings), [findings]);
  const filter = filterS ?? (suggested.size ? "SUGGESTED" : "ALL_GAPS");
  const context = useMemo(() => [...latestByReport(ex.data ?? []).values()].flatMap((e) => {
    const report = reports.data?.find((r) => r.id === e.report_id);
    if (!report) return [];
    return e.propagation.map((p) => ({ ...p, report }));
  }), [ex.data, reports.data]);

  const eligible = useMemo(() => findings.filter(f => f.novelty !== "ALREADY_MODELLED" && !f.context_only), [findings]);
  const displayed = useMemo(() => eligible.filter(f => {
    if (only && (f.review !== "pending" || reviews.data?.some(r =>
      r.extraction_id === f.extraction_id && r.decision === "unsure" &&
      ((r.mapping_type === "ttp" && r.mapping_key === `${f.ttp.framework}|${f.ttp.id}`) ||
       (r.mapping_type === "direct_component" && r.mapping_key === f.component_id))))) return false;
    if (filter === "SUGGESTED") return suggestedEvidence(f, suggested);
    return filter === "ALL_GAPS" ? f.novelty !== "COVERED_BY_EQUIVALENT" : f.novelty === filter;
  }), [eligible, filter, suggested, only, reviews.data]);
  const rows = useMemo<Row[]>(() => {
    if (!nov || !ex.data) return [];
    const name = (id: string) => comps.data?.find((c) => c.id === id)?.name ?? id;
    const out: Row[] = [];
      for (const f of eligible) {
        out.push({
          finding: f, key: gapKey(f), component_id: f.component_id, component: name(f.component_id), kind: f.kind, confidence: f.confidence, technique: f.ttp.id, name: f.ttp.official_name ?? f.ttp.name,
          framework: f.ttp.framework, baseline_id: f.legacy_id ?? "", equivalent: f.covered_by ?? f.equivalent_ids?.join(" ") ?? "", novelty: f.novelty, report_id: f.report.id, report: f.report.title,
          evidence: f.ttp.evidence_text, evidence_type: f.context_only ? `${f.evidence_type ?? ""} (context, not a gap)` : f.evidence_type ?? "unlabelled", review: f.review,
        });
      }
    return out.sort((a, b) => a.component_id.localeCompare(b.component_id, undefined, { numeric: true }));
  }, [nov, ex.data, comps.data, eligible]);

  const gaps = rows.filter((r) => r.novelty !== "COVERED_BY_EQUIVALENT");
  const visible = new Set(displayed);
  const shown = rows.filter(r => visible.has(r.finding));
  const distinctCount = (items: Row[]) => new Set(items.map((r) => `${r.component_id}|${r.framework}|${r.technique}`)).size;

  const months=useMemo(()=>{
    const bins=new Map<string,Set<string>>();
    for(const f of findings){
      if(f.review==="reject"||f.low_confidence||f.context_only||!["NEW_FOR_COMPONENT","NEW_TO_MODEL"].includes(f.novelty))continue;
      const key=(f.report.published_date||f.report.created_at).slice(0,7);
      if(!/^\d{4}-\d{2}$/.test(key))continue;
      if(!bins.has(key))bins.set(key,new Set());
      bins.get(key)!.add(gapKey(f));
    }
    return [...bins].sort(([a],[b])=>a.localeCompare(b)).slice(-12);
  },[findings]);
  function exportCsv() {
    const cols: (keyof Row)[] = ["component_id", "component", "kind", "confidence", "framework", "technique", "name", "baseline_id", "equivalent", "novelty", "report", "evidence", "evidence_type", "review"];
    const esc = (v: string) => csvCell(v);
    download("model_gaps.csv", [cols.join(","), ...shown.map((r) => cols.map((c) => esc(String(r[c]))).join(","))].join("\n"), "text/csv");
  }

  const loadError = ex.error ?? reports.error ?? reviews.error ?? comps.error;
  const loading = !nov || ex.isLoading || reports.isLoading || reviews.isLoading;
  // Until every query has answered, counts would read as zero; show a placeholder instead of a misleading 0.
  const num = (v: number) => loading ? <span aria-hidden className="inline-block h-3.5 w-6 animate-pulse rounded bg-muted align-middle" /> : v;
  if (loadError) return <p role="alert" className="p-6 text-destructive">{loadError.message}</p>;
  return (
    <div className="page-wide space-y-5">
      <PageHeader eyebrow="Research" title="Model comparison" description="Review techniques linked to ship components in published reports. Each gap is a component and technique pair missing from the reference model. Check the source before updating the model."
        actions={canExport() && <><Button size="sm" variant="outline" disabled={!shown.length||tab!=="direct"} onClick={()=>download("model_gaps.json",JSON.stringify({generated:new Date().toISOString(),filter,includeLowConfidence,includeNav,only,rows:shown.map(r=>({component:r.component_id,framework:r.framework,technique:r.technique,novelty:r.novelty,confidence:r.confidence,review:r.review,report:r.report_id,extraction:r.finding.extraction_id,date:r.finding.report.published_date||r.finding.report.created_at}))},null,2),"application/json")}>JSON</Button><Button size="sm" variant="outline" onClick={exportCsv} disabled={!shown.length || tab !== "direct"}><Download className="h-3.5 w-3.5" />Export CSV</Button></>} />
      {component&&<div className="flex flex-wrap items-center gap-2 text-sm"><span>{component} · {comps.data?.find(c=>c.id===component)?.name}</span><Link className="lab-button" to="/gaps" search={{}}>{t("All components")}</Link><Link className="lab-button" to="/feed" search={{component}}>{t("News")} →</Link></div>}
      <PageGuide id="gaps" steps={["Each row is an attack the news links to a part of the ship, while the reference threat model of the autonomous ship does not expect it for that part.", "Open a row to read the news item, the exact quote behind it and the scenario that shows what it could mean for an autonomous ship.", "Maintainers of the reference model can confirm or dismiss a row and export CSV to update the model; nothing has to be reviewed to read."]} note="“New threat”: the reference model does not list this technique anywhere. “New for this part”: it does, but only for other parts." />
      <div aria-label="Distinct gap summary" aria-busy={loading} className="toolbar desk-gap-counts gap-x-6">
        <span><strong>{num(summary.total)}</strong> distinct gaps from <strong>{num(summary.findings)}</strong> news findings</span>
        <span title="Reported by at least two distinct outlets with high confidence"><strong>{num(suggested.size)}</strong> suggested</span>
        <span><strong>{num(summary.newForComponent)}</strong> new for a part</span>
        <span><strong>{num(summary.newToModel)}</strong> new threats</span>
        <span title="You confirmed both the technique and the component"><strong>{num(summary.accepted)}</strong> confirmed by you</span>
        <span className="text-muted-foreground">Only parts the news names directly, with confidence of at least 60%{includeNav ? "" : " · routine GPS notices left out"}</span>
        {(only||grouped||includeLowConfidence||includeNav||showContext||filterS)&&<ResetFilters onReset={()=>{
          setFilter(null);setOnly(false);setGrouped(false);setIncludeLowConfidence(false);setIncludeNav(false);setShowContext(false);
        }}/>} 
      </div>
      <Tabs value={tab} onValueChange={setTab}><TabsList className="h-auto flex-wrap"><TabsTrigger value="direct">New attack paths</TabsTrigger><TabsTrigger value="context">Parts that could be affected</TabsTrigger></TabsList></Tabs>
      {tab==="direct"&&months.length>0&&<details className="card-surface p-4 text-sm">
        <summary className="cursor-pointer font-semibold">{t("Gap history by report month")}</summary>
        <p className="my-3 text-xs text-muted-foreground">{t("Distinct pairs in each reporting month against the current model, before list filters. Months without reports are omitted. Missing publication dates use the import date.")}</p>
        <div className="grid gap-2 sm:grid-cols-2">{months.map(([month,keys])=><div key={month} className="flex items-center gap-3 text-xs tabular-nums"><span>{month}</span><div className="h-2 flex-1 overflow-hidden rounded bg-muted"><div className="h-full rounded bg-primary" style={{width:100*keys.size/Math.max(...months.map(m=>m[1].size))+"%"}}/></div><b>{keys.size}</b></div>)}</div>
      </details>}
      {tab === "direct" && <div className="flex flex-wrap items-center gap-2">
        <div role="radiogroup" aria-label="Kind of new attack path" className="seg-track">
          {(["SUGGESTED", "ALL_GAPS", "NEW_TO_MODEL", "NEW_FOR_COMPONENT", "COVERED_BY_EQUIVALENT"] as const).map((k) => (
            <button key={k} role="radio" aria-checked={filter === k} onClick={() => setFilter(k)} className="seg-btn">
              {k === "SUGGESTED" ? <><Sparkles className="h-3 w-3 text-primary" />Suggested</> : k === "ALL_GAPS" ? "All" : NOVELTY_LABEL[k]} <span className="seg-count">{num(k === "SUGGESTED" ? suggested.size : distinctCount(k === "ALL_GAPS" ? gaps : rows.filter((r) => r.novelty === k)))}</span>
            </button>
          ))}
        </div>
        <Popover>
          <PopoverTrigger asChild><Button size="sm" variant="outline"><SlidersHorizontal className="h-4 w-4" />Filters{[includeLowConfidence, !only, grouped, includeNav, showContext].filter(Boolean).length ? ` · ${[includeLowConfidence, !only, grouped, includeNav, showContext].filter(Boolean).length}` : ""}</Button></PopoverTrigger>
          <PopoverContent align="start" className="w-72 space-y-3 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} />Hide findings I already checked</label>
            <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={showContext} onChange={(e) => setShowContext(e.target.checked)} /><span>Also show advice and what-if findings<span className="block text-xs text-muted-foreground">These entries are read only and excluded from decisions and CSV exports.</span></span></label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={includeLowConfidence} onChange={(e) => setIncludeLowConfidence(e.target.checked)} />Include low-confidence findings (below 60%)</label>
            <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={includeNav} onChange={(e) => setIncludeNav(e.target.checked)} /><span>Include routine GPS notices<span className="block text-xs text-muted-foreground">"GPS unreliable" notices are usually planned tests, so they are left out unless they mention jamming or spoofing.</span></span></label>
            <div><div className="mb-1 text-xs text-muted-foreground">Group by</div><div className="inline-flex rounded-md border p-0.5 text-xs">{([["Finding", false], ["Distinct gap", true]] as const).map(([l, v]) => <button key={l} aria-pressed={grouped === v} onClick={() => setGrouped(v)} className={cn("rounded px-2 py-1", grouped === v && "bg-muted font-medium")}>{l}</button>)}</div></div>
          </PopoverContent>
        </Popover>
      </div>}
      {tab === "direct" && filter === "SUGGESTED" && !loading && <p className="-mt-1 text-xs text-muted-foreground">
        {suggested.size ? `Reported by at least ${SUGGEST_MIN_SOURCES} distinct outlets as a real attack or vulnerability, with at least ${Math.round(SUGGEST_MIN_CONFIDENCE * 100)}% confidence. Confirm the right ones, then add them to the reference threat model. Use All to inspect the remaining findings.`
          : "Nothing suggested right now: no gap is reported by two distinct outlets yet. The full list is under All."}
      </p>}
      {showContext && tab === "direct" && <details className="rounded border p-3 text-sm">
        <summary className="cursor-pointer">Advice and hypothetical scenarios · read only ({findings.filter(f => f.context_only).length})</summary>
        {findings.filter(f => f.context_only).map((f,i) => <p key={i} className="mt-2"><Link className="text-primary" to="/reports/$id" params={{id:f.report.id}}>{f.report.title}</Link> · {f.component_id} · {f.ttp.id} · {f.ttp.evidence_text}</p>)}
      </details>}
      {tab === "context" ? <div className="overflow-x-auto rounded-md border"><table className="w-full text-xs"><thead className="border-b text-left"><tr>{["Could be affected", "Through", "News item"].map((h) => <th scope="col" className="p-3" key={h}>{h}</th>)}</tr></thead><tbody className="divide-y">{context.map((p) => <tr key={`${p.report.id}|${p.component_id}`}><td className="p-3"><Mono>{p.component_id}</Mono><div className="text-muted-foreground">depends on a named part</div></td><td className="p-3"><Mono>{p.path.join(" → ")}</Mono></td><td className="p-3"><Link className="text-primary" to="/reports/$id" params={{ id: p.report.id }}>{p.report.title}</Link></td></tr>)}</tbody></table>{!context.length && <EmptyState title="No dependent parts to show" />}</div> : <div>{loading ? <Skeleton className="h-80"/> : <GapReviewList key={filter} findings={displayed} allFindings={findings} suggested={suggested} names={Object.fromEntries((comps.data ?? []).map(c => [c.id,c.name]))} reviews={reviews.data ?? []} only={only} grouped={grouped || filter === "SUGGESTED"}/>}<div className="mt-5"><ModelAdditions names={Object.fromEntries((comps.data ?? []).map(c => [c.id,c.name]))} /></div></div>}
    </div>
  );
}
