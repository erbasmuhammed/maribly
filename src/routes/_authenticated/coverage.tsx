import { ResetFilters } from "@/components/WorkspaceDesign";
import { canExport } from "@/lib/accessMode";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useT } from "@/lib/i18n";
import { PageHeader } from "@/components/PageHeader";
import { PageGuide } from "@/components/PageGuide";
import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Image } from "lucide-react";
import { computeCoverage, FRAMEWORKS, useDecisionData, WINDOWS, type Scope, type Window } from "@/lib/decision";
import { CoverageLegend, CoverageMatrix, CELL_STYLE } from "@/components/CoverageMatrix";
import { TechniqueNewsList } from "@/components/TechniqueNewsList";
import { Skeleton } from "@/components/Flag";
import { Button } from "@/components/ui/button";
import { download } from "@/lib/download";
import { csvCell } from "@/lib/csvSafe";
import { exportPng, exportSvg } from "@/lib/exportChart";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/coverage")({
  head: () => ({
    meta: [
      { title: "Technique coverage — Maribly" },
      { name: "description", content: "MITRE techniques seen in the news, set against what the reference threat model expects." },
      { property: "og:title", content: "Technique coverage — Maribly" },
      { property: "og:description", content: "MITRE techniques seen in the news, set against what the reference threat model expects." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CoveragePage,
});

const seg = (_on: boolean) => "seg-btn";
const SHORT: Record<string, string> = { "ATT&CK ICS": "ATT&CK ICS", "ATT&CK Enterprise": "Enterprise", ATLAS: "ATLAS", EMB3D: "EMB3D" };

function CoveragePage() {
  const t=useT();
  const [find,setFind]=useState("");
  const [list,setList]=useState(false);
  const [fw, setFw] = useState<string>("ATT&CK ICS");
  const [scopeKey, setScopeKey] = useState("all");
  const [window, setWindow] = useState<Window>(0);
  const [acceptedOnly, setAcceptedOnly] = useState(false);
  const [show, setShow] = useState<"news" | "model" | "all">("news");
  // One news item: the matrix and the list below show only the techniques that item used.
  const [newsId, setNewsId] = useState<string>("");
  const { data } = useDecisionData();
  const scope: Scope = scopeKey === "all" ? { kind: "all" } : (() => { const [k, ...v] = scopeKey.split(":"); return { kind: k as "layer", value: v.join(":") }; })();
  const full = useMemo(() => data && data.kb.length ? computeCoverage(data, fw, scope, window, acceptedOnly) : null, [data, fw, scopeKey, window, acceptedOnly]); // eslint-disable-line react-hooks/exhaustive-deps
  // Per-framework count of techniques seen in news, for the framework tabs.
  const seenBy = useMemo(() => data && data.kb.length ? Object.fromEntries(FRAMEWORKS.map((f) => [f, computeCoverage(data, f, scope, window, acceptedOnly).cells.filter((c) => c.count > 0).length])) : {} as Record<string, number>, [data, scopeKey, window, acceptedOnly]); // eslint-disable-line react-hooks/exhaustive-deps
  const cov = useMemo(() => {
    if (!full) return null;
    const keep = (c: (typeof full.cells)[number]) => show === "all" || c.count > 0 || (show === "model" && c.baselineComps.length > 0);
    const term=find.trim().toLowerCase();
    const cells = full.cells.filter(c=>keep(c)&&(!term||[c.tech.technique_id,c.tech.name,...c.tech.tactics].join(" ").toLowerCase().includes(term)));
    return { cells, tactics: full.tactics.filter((t) => cells.some((c) => c.tech.tactics.includes(t))) };
  }, [full, show, find]);
  const newsOptions = useMemo(() => {
    const m = new Map<string, { title: string; date: string; n: number }>();
    for (const c of cov?.cells ?? []) for (const it of c.items) { const o = m.get(it.reportId) ?? { title: it.title, date: it.date, n: 0 }; o.n++; m.set(it.reportId, o); }
    return [...m.entries()].map(([id, o]) => ({ id, ...o })).sort((a, b) => b.date.localeCompare(a.date));
  }, [cov]);
  useEffect(() => { if (newsId && !newsOptions.some((o) => o.id === newsId)) setNewsId(""); }, [newsOptions, newsId]);
  const shown = useMemo(() => {
    if (!cov || !newsId) return cov;
    const cells = cov.cells.filter((c) => c.items.some((it) => it.reportId === newsId)).map((c) => ({ ...c, count: 1, items: c.items.filter((it) => it.reportId === newsId), components: c.items.find((it) => it.reportId === newsId)?.components ?? c.components }));
    return { cells, tactics: cov.tactics.filter((t) => cells.some((c) => c.tech.tactics.includes(t))) };
  }, [cov, newsId]);
  const svg = useRef<SVGSVGElement>(null);
  const compName = (cid: string) => { const c = data?.comps.find((x) => x.id === cid); return c ? (c.short_name || c.name) : cid; };
  const name = `coverage-${SHORT[fw]?.replace(/\W+/g, "-").toLowerCase()}-${scopeKey.replace(/\W+/g, "-")}-${window || "all"}d`;
  const counts = shown ? Object.fromEntries(Object.keys(CELL_STYLE).map((k) => [k, shown.cells.filter((c) => c.state === k).length])) : {};
  const csv = () => shown && download(`${name}.csv`, [["framework", "technique_id", "name", "tactics", "legacy_ids", "state", "cti_items", "components_seen", "baseline_components", "latest_item"].join(","),
    ...shown.cells.map((c) => [fw, c.tech.technique_id, c.tech.name, c.tech.tactics.join(" "), c.legacy.join(" "), CELL_STYLE[c.state].label, c.count, c.components.join(" "), c.baselineComps.join(" "), newsId?newsOptions.find(x=>x.id===newsId)?.title??"":c.latest?.title ?? ""].map(csvCell).join(","))].join("\n"), "text/csv");
  const layers = [...new Set((data?.comps ?? []).map((c) => c.layer))], groups = [...new Set((data?.comps ?? []).map((c) => c.category).filter(Boolean))] as string[];

  return (
    <div className="page-wide space-y-5">
      <PageHeader eyebrow="Research" title="Technique coverage" description="Which MITRE techniques the news used, in which articles and on which parts of the ship, set against the reference threat model. Only techniques that appear in news are shown unless you widen the view."
        actions={<>
          {canExport() && <><Button size="sm" variant="outline" disabled={!cov||list} onClick={()=>svg.current && exportPng(svg.current, name)}><Image className="h-3.5 w-3.5" />PNG</Button>
          <Button size="sm" variant="outline" disabled={!cov||list} onClick={()=>svg.current && exportSvg(svg.current, name)}><Image className="h-3.5 w-3.5" />SVG</Button>
          <Button size="sm" variant="outline" disabled={!shown?.cells.length} onClick={()=>shown&&download(name+".json",JSON.stringify({framework:fw,scope:scopeKey,days:window,acceptedOnly,report:newsId||null,generated:new Date().toISOString(),techniques:shown.cells.map(c=>({id:c.tech.technique_id,state:c.state,reports:c.count,components:c.components,baseline:c.baselineComps}))},null,2),"application/json")}>JSON</Button>
          <Button size="sm" variant="outline" disabled={!shown?.cells.length} onClick={csv}><Download className="h-3.5 w-3.5" />CSV</Button></>}
        </>} />
      <PageGuide id="coverage" steps={["Each cell is a MITRE technique the news used, grouped by attack stage. Pick a framework at the top.", "The colour tells you whether the reference threat model already expects it, expects something similar, or does not expect it yet. Darker means more news.", "Pick one news item to see only the techniques it used. Below the table, each technique lists its articles."]} />
      <div className="toolbar">
        <select aria-label="Show one news item" value={newsId} onChange={(e) => setNewsId(e.target.value)} className="h-8 max-w-[22rem] rounded-lg border bg-card px-2">
          <option value="">All news ({newsOptions.length})</option>
          {newsOptions.map((o) => <option key={o.id} value={o.id}>{o.title.length > 70 ? `${o.title.slice(0, 70)}…` : o.title} · {o.n} technique{o.n === 1 ? "" : "s"}</option>)}
        </select>
        <div className="seg-track" role="tablist" aria-label="Framework">{FRAMEWORKS.map((f) => <button key={f} role="tab" aria-selected={fw === f} className={seg(fw === f)} onClick={() => setFw(f)}>{SHORT[f]}{seenBy[f] !== undefined && <span className="seg-count">{seenBy[f]}</span>}</button>)}</div>
        <div className="seg-track" role="group" aria-label="Which techniques">{([["news", "Seen in news"], ["model", "News + threat model"], ["all", "All techniques"]] as const).map(([k, l]) => <button key={k} aria-pressed={show === k} className={seg(show === k)} onClick={() => setShow(k)}>{l}</button>)}</div>
        <select aria-label="Scope" value={scopeKey} onChange={(e) => setScopeKey(e.target.value)} className="h-8 rounded-lg border bg-card px-2">
          <option value="all">All components</option>
          <optgroup label="Layer">{layers.map((l) => <option key={l} value={`layer:${l}`}>{l}</option>)}</optgroup>
          <optgroup label="Group">{groups.map((g) => <option key={g} value={`group:${g}`}>{g}</option>)}</optgroup>
          <optgroup label="Component">{(data?.comps ?? []).map((c) => <option key={c.id} value={`component:${c.id}`}>{c.id} {c.short_name || c.name}</option>)}</optgroup>
        </select>
        <div className="seg-track" role="group" aria-label="Window">{[...WINDOWS, 0 as const].map((w) => <button key={w} aria-pressed={window === w} className={seg(window === w)} onClick={() => setWindow(w)}>{w ? `${w} d` : "All time"}</button>)}</div>
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={acceptedOnly} onChange={(e) => setAcceptedOnly(e.target.checked)} />Confirmed gaps only</label>
      </div>
      {cov && <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs">{Object.entries(CELL_STYLE).filter(([k]) => k !== "none").map(([k, s]) => <span key={k}><strong>{counts[k]}</strong> {s.label.toLowerCase()}</span>)}<span className="text-muted-foreground">{cov.cells.length} of {full?.cells.length ?? 0} techniques shown</span></div>}
      <div className="flex flex-wrap items-center gap-3">
        <input type="search" className="h-10 min-w-0 flex-1 rounded-lg border bg-card px-3 text-sm" value={find} onChange={e=>setFind(e.target.value)} aria-label={t("Find technique or tactic")} placeholder={t("Find technique or tactic")}/>
        <div className="seg-track">{[t("Matrix"),t("List")].map((l,i)=><button type="button" key={l} className="seg-btn" aria-pressed={list===(i===1)} onClick={()=>setList(i===1)}>{l}</button>)}</div>
        {cov&&<span className="text-sm tabular-nums text-muted-foreground">{t("Techniques")} · {shown?.cells.length??0}</span>}
        {(find||fw!=="ATT&CK ICS"||scopeKey!=="all"||window!==0||acceptedOnly||show!=="news"||newsId)&&<ResetFilters onReset={()=>{
          setFind("");setFw("ATT&CK ICS");setScopeKey("all");setWindow(0);setAcceptedOnly(false);setShow("news");setNewsId("");
        }}/>} 
      </div>
      {!list&&<CoverageLegend />}
      {!cov ? <Skeleton className="h-[480px]" /> : find.trim()&&!cov.cells.length?<p className="p-4 text-sm">{t("No items match")}</p>: cov.cells.length === 0 ? <div className="card-surface p-10 text-center text-sm text-muted-foreground">No news has been mapped to {SHORT[fw]} techniques{window ? ` in the last ${window} days` : ""} yet.{show === "news" && <> <button className="text-primary hover:underline" onClick={() => setShow("model")}>Show techniques in the reference threat model</button></>}</div> : <>
        {newsId && <div className="flex flex-wrap items-center gap-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-[13px]"><span className="text-muted-foreground">Showing the techniques used in</span><Link to="/reports/$id" params={{ id: newsId }} className="font-medium hover:text-primary hover:underline">{newsOptions.find((o) => o.id === newsId)?.title}</Link><button type="button" onClick={() => setNewsId("")} className="ml-auto text-primary hover:underline">Show all news</button></div>}
        {!list&&<div className="card-surface overflow-x-auto p-3"><CoverageMatrix ref={svg} cells={shown!.cells} tactics={shown!.tactics} framework={fw} /></div>}
        <h3 className="pt-2 text-[15px] font-semibold">Techniques and the news behind them</h3>
        <TechniqueNewsList cells={shown!.cells} framework={fw} name={compName} />
      </>}
    </div>
  );
}
