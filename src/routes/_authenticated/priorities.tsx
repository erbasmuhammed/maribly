import { ResetFilters } from "@/components/WorkspaceDesign";
import { canExport } from "@/lib/accessMode";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useT } from "@/lib/i18n";
import { PageHeader } from "@/components/PageHeader";
import { PageGuide } from "@/components/PageGuide";
import { useMemo, useRef, useState } from "react";
import { Download, Image } from "lucide-react";
import { computePriorities, QUADRANT_ORDER, useDecisionData, whyPriority, WINDOWS, type ImpactMode, type Window } from "@/lib/decision";
import { PriorityMatrix } from "@/components/PriorityMatrix";
import {SCENARIO_KINDS,scenarioDefinition} from "@/lib/scenario";
import { Why } from "@/components/Why";
import { Mono, Section, Skeleton } from "@/components/Flag";
import { Button } from "@/components/ui/button";
import { download } from "@/lib/download";
import { csvCell } from "@/lib/csvSafe";
import { exportPng, exportSvg } from "@/lib/exportChart";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/priorities")({
  head: () => ({
    meta: [
      { title: "Component priorities — Maribly" },
      { name: "description", content: "Which parts of the ship combine recent news activity with high impact." },
      { property: "og:title", content: "Component priorities — Maribly" },
      { property: "og:description", content: "Which parts of the ship combine recent news activity with high impact." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PrioritiesPage,
});

export const IMPACT_LABEL: Record<ImpactMode, string> = { combined: "risk and dependent parts combined", risk: "highest risk in the reference threat model", reach: "number of parts that depend on it" };
const seg = (_on: boolean) => "seg-btn";

function PrioritiesPage() {
  const t=useT();
  const [term,search]=useState("");
  const [window, setWindow] = useState<Window>(30);
  const [impact, setImpact] = useState<ImpactMode>("combined");
  const [downstream, setDownstream] = useState(false);
  const { data } = useDecisionData();
  const pr = useMemo(() => data && computePriorities(data, { window, downstream, impact }), [data, window, downstream, impact]);
  const svg = useRef<SVGSVGElement>(null);
  const name = `priority-matrix-${window || "all"}d-${impact}`;
  const csv = () => pr && download(`${name}.csv`, [["component_id", "name", "layer", "quadrant", "cti_activity", "impact", "max_residual_risk", "downstream_reach", "open_gaps", "direct_items", "downstream_items", "top_techniques", "latest_item"].join(","),
    ...pr.rows.map((r) => [r.c.id, r.c.name, r.c.layer, r.quadrant, r.activity.toFixed(4), r.impact.toFixed(4), r.risk, r.reach, r.openGaps, r.directItems, r.downstreamItems, r.topTechniques.join(" "), r.latest?.title ?? ""].map(csvCell).join(","))].join("\n"), "text/csv");

  return (
    <div className="page-wide space-y-5">
      <PageHeader eyebrow="Research" title="Component priorities" description={<>Which parts of the ship combine recent news with high impact. Counts news that names a part directly{downstream ? ", plus news about parts it depends on at 30% weight" : ""}.</>}
        actions={<>
          {canExport() && <><Button size="sm" variant="outline" disabled={!pr} onClick={() => svg.current && exportPng(svg.current, name)}><Image className="h-3.5 w-3.5" />PNG</Button>
          <Button size="sm" variant="outline" disabled={!pr} onClick={() => svg.current && exportSvg(svg.current, name)}><Image className="h-3.5 w-3.5" />SVG</Button>
          <Button size="sm" variant="outline" disabled={!pr} onClick={csv}><Download className="h-3.5 w-3.5" />CSV</Button></>}
        </>} />
      <PageGuide id="priorities" steps={["Each dot is a part of the ship. Further right means more recent news about it; higher up means more impact in the reference threat model.", "Start in the top-right corner: parts that are active in the news and high impact.", "Click a part to open its news, techniques and gaps."]} note="This suggests an order to look at things in; it is not a risk forecast." />
      <div className="toolbar">
        <div className="seg-track" role="group" aria-label="Window">{[...WINDOWS, 0 as const].map((w) => <button key={w} aria-pressed={window === w} className={seg(window === w)} onClick={() => setWindow(w)}>{w ? t("{n} days",{n:w}) : t("All time")}</button>)}</div>
        <div className="seg-track" role="group" aria-label="Impact axis">{(["combined", "risk", "reach"] as const).map((m) => <button key={m} aria-pressed={impact === m} className={seg(impact === m)} onClick={() => setImpact(m)}>{m === "combined" ? "Combined" : m === "risk" ? "Threat model risk" : "Dependent parts"}</button>)}</div>
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={downstream} onChange={(e) => setDownstream(e.target.checked)} />Include news about parts it depends on (lower weight)</label>
        {(term||window!==30||impact!=="combined"||downstream)&&<ResetFilters onReset={()=>{search("");setWindow(30);setImpact("combined");setDownstream(false);}}/>}
      </div>
      {pr&&<section aria-label={t("Review first")} className="grid gap-3 md:grid-cols-3">
        {QUADRANT_ORDER.flatMap(q=>pr.rows.filter(r=>r.quadrant===q&&(r.directItems>0||(downstream&&r.downstreamItems>0)))).slice(0,3).map((r,i)=><Link key={r.c.id} to="/component/$id" params={{id:r.c.id}} className="card-surface min-w-0 p-4 hover:border-primary/60">
          <div className="flex items-center justify-between gap-2 text-xs text-primary"><b>0{i+1} · {t(r.quadrant)}</b><span className="shrink-0">{window ? t("{n} days",{n:window}) : t("All time")} ↗</span></div>
          <h3 className="my-1 break-words font-semibold">{r.c.name}</h3>
          <p className="text-xs text-muted-foreground">{t("{n} direct articles · {g} open gaps",{n:r.directItems,g:r.openGaps})}</p>
          {r.latest&&<p className="mt-3 line-clamp-2 border-t pt-2 text-[13px]">{r.latest.title}</p>}
        </Link>)}
      </section>}
      {!pr ? <Skeleton className="h-[440px]" /> : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="card-surface p-3"><PriorityMatrix ref={svg} rows={pr.rows} medianImpact={pr.medianImpact} medianActivity={pr.medianActivity} xLabel={IMPACT_LABEL[impact]} /></div>
          <Section title="Ranked components" count={pr.rows.length}>
            <div className="desk-inline"><input type="search" aria-label={t("Find a ship system")} placeholder={t("Find a ship system")} value={term} onChange={e=>search(e.target.value)}/></div>
            {term&&!pr.rows.some(r=>(r.c.id+" "+r.c.name).toLowerCase().includes(term.trim().toLowerCase()))&&<p className="px-4 pb-4 text-sm text-muted-foreground">{t("No matching results")}</p>}
            <ol className="max-h-[560px] divide-y overflow-auto text-xs">
              {QUADRANT_ORDER.flatMap((q) => pr.rows.filter((r) => r.quadrant === q)).map((r, i) => !(r.c.id+" "+r.c.name).toLowerCase().includes(term.trim().toLowerCase())?null:(
                <li key={r.c.id} className="flex items-center gap-2 px-3 py-2">
                  <Mono className="w-5 text-muted-foreground">{i + 1}</Mono>
                  <div className="min-w-0 flex-1"><Link to="/component/$id" params={{ id: r.c.id }} className="font-medium hover:underline">{r.c.id} {r.c.short_name || r.c.name}</Link>
                    <div className="text-muted-foreground">{r.quadrant} · activity {r.activity.toFixed(2)} · impact {r.impact.toFixed(2)} · {r.openGaps} gaps</div>
                    <div className="mt-1 flex flex-wrap gap-2 text-xs text-primary">
                      <Link to="/feed" search={{component:r.c.id}}>{t("News")}</Link>
                      <Link to="/gaps" search={{component:r.c.id}}>{t("Model comparison")}</Link>
                      {SCENARIO_KINDS.filter(k=>scenarioDefinition(k).components.some(c=>c===r.c.id)).slice(0,1).map(k=><Link key={k} to="/scenarios" search={{s:k}}>{t("Try scenario")} →</Link>)}
                    </div></div>
                  <Why title={`Why is ${r.c.id} here?`} lines={() => whyPriority(r, impact, pr)} />
                </li>
              ))}
            </ol>
          </Section>
        </div>
      )}
    </div>
  );
}
