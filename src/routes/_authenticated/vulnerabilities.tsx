import { ResetFilters, SummaryStrip } from "@/components/WorkspaceDesign";
import { ShieldAlert as RiskIcon, CircleAlert as KnownIcon, Network as SystemIcon, Files as StoryIcon } from "lucide-react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import { ExternalLink, Search } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Badge, EmptyState, Skeleton } from "@/components/Flag";
import { ItemList } from "@/components/intel/ItemList";
import { useFeed } from "@/lib/useFeed";
import { mentionsVersion } from "@/lib/briefScope";
import { fetchVessel } from "@/lib/vessel";
import { equipmentMatches, vulnerabilities } from "@/lib/intel";
import { epssScores } from "@/lib/epss.functions";
import { LOCALE, useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/vulnerabilities")({
  head: () => ({ meta: [{ title: "Vulnerabilities — Maribly" }] }),
  component: VulnPage,
});

function VulnPage() {
  const { t, lang } = useI18n();
  const { cards, components, loading: fetching, readerLoading, error: feedError } = useFeed();
  const loading = fetching || (readerLoading && !feedError);
  const [q, setQ] = useState("");
  const [installed,setInstalled]=useState(false);
  const vessel=useQuery({queryKey:["vessel"],queryFn:fetchVessel});
  const inventory=useMemo(()=>{
    const ids=new Map<string,Set<string>>();
    for(const eq of vessel.data?.equipment??[]){
      for(const c of equipmentMatches(eq,cards)){
        const labels=ids.get(c.item.id)??new Set<string>();
        labels.add([eq.vendor,eq.product,eq.version,eq.version?(mentionsVersion(c.text+" "+c.evidence,eq.version)?t("Version mentioned"):t("Version not stated exactly")):""].filter(Boolean).join(" · "));
        ids.set(c.item.id,labels);
      }
    }
    return ids;
  },[cards,vessel.data,t]);
  const [mapped,setMapped]=useState(false);
  const [kevOnly, setKevOnly] = useState(false);
  const all = useMemo(() => vulnerabilities(cards), [cards]);
  const getEpss = useServerFn(epssScores);
  const epss = useQuery({ queryKey: ["epss", all.map((x) => x.id).join(",")], enabled: all.length > 0, staleTime: 6 * 3600e3, queryFn: () => getEpss({ data: { cves: all.slice(0, 300).map((x) => x.id) } }) });
  const name = (id: string) => components.find((c) => c.id === id)?.name ?? id;
  const shown = all.filter((x) => (!installed||x.items.some(c=>inventory.has(c.item.id))) && (!mapped || x.parts.size>0) && (!kevOnly || x.kev) && (!q.trim() || `${x.id} ${x.description ?? ""} ${[...x.parts].map(id=>id+" "+name(id)).join(" ")}`.toLowerCase().includes(q.trim().toLowerCase())))
    .sort((a, b) => Number(b.kev) - Number(a.kev) || (epss.data?.[b.id]?.epss ?? 0) - (epss.data?.[a.id]?.epss ?? 0) || b.last.localeCompare(a.last));
  return (
    <div className="page-wide space-y-5">
      <PageHeader eyebrow={t("Research")} title={t("Vulnerabilities")} description={t("CVEs named in the analysed news and confirmed in NVD, with the ship parts they concern. Known exploited (CISA KEV) first, then by EPSS, the estimated chance of exploitation in the next 30 days.")} />
      {!loading&&!feedError&&<SummaryStrip items={[
        {label:t("Vulnerabilities"),value:shown.length,icon:RiskIcon},
        {label:t("Known exploited"),value:shown.filter(v=>v.kev).length,icon:KnownIcon,tone:"amber"},
        {label:t("Linked systems"),value:new Set(shown.flatMap(v=>[...v.parts])).size,icon:SystemIcon,tone:"blue"},
        {label:t("Reports"),value:new Set(shown.flatMap(v=>v.items.map(c=>c.item.id))).size,icon:StoryIcon,tone:"green"}
      ]}/>}
      <div className="toolbar">
        <div className="relative min-w-[220px] flex-1"><Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Search CVE, description or ship system")} aria-label={t("Search CVE, description or ship system")} className="h-8 w-full rounded-md border bg-background pl-8 pr-2 text-[13px] outline-none focus:border-primary/50" /></div>
        <label className="inline-flex items-center gap-2"><input type="checkbox" checked={kevOnly} onChange={(e) => setKevOnly(e.target.checked)} />{t("Known exploited only")}</label>
        <label className="inline-flex items-center gap-2"><input type="checkbox" checked={mapped} onChange={(e)=>setMapped(e.target.checked)}/>{t("Mapped systems only")}</label>
        {vessel.data?.equipment.length?<label className="inline-flex items-center gap-2"><input type="checkbox" checked={installed} onChange={()=>setInstalled(!installed)}/>{t("Article mentions my equipment")}</label>:<Link to="/vessel" className="text-primary">{t("My ship")} ↗</Link>}
        {!loading && !feedError && <span className="text-muted-foreground">{t("{n} CVEs", { n: shown.length })}{epss.isError ? ` · ${t("EPSS unavailable right now")}` : ""}</span>}
        {(q||mapped||kevOnly||installed)&&<ResetFilters onReset={()=>{setQ("");setMapped(false);setKevOnly(false);setInstalled(false);}}/>}
      </div>
      {feedError ? <p role="alert" className="p-3 text-destructive">{feedError.message}</p> : loading ? <Skeleton className="h-80 rounded-xl" /> : !shown.length ? <div className="card-surface"><EmptyState title={t("No vulnerabilities")}>{t("No analysed article names a confirmed CVE that matches.")}</EmptyState></div> : (
        <div className="space-y-2">
          {shown.map((x) => { const e = epss.data?.[x.id]; return (
            <details key={x.id} data-known={!!x.kev} className="card-surface group p-4">
              <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1.5">
                <a href={`https://nvd.nist.gov/vuln/detail/${x.id}`} target="_blank" rel="noreferrer" onClick={(ev) => ev.stopPropagation()} className="inline-flex items-center gap-1 font-mono text-[13px] font-semibold hover:text-primary">{x.id}<ExternalLink className="h-3 w-3" /></a>
                {x.kev && <Badge tone="mismatch">{t("Known exploited (CISA KEV)")}</Badge>}
                {e && <span title={t("EPSS {date}", { date: e.date })} className={cn("rounded-full px-2 py-0.5 font-mono text-[11px]", e.epss >= 0.1 ? "bg-destructive/15 text-destructive" : e.epss >= 0.01 ? "bg-warning/15 text-warning-foreground" : "bg-muted text-muted-foreground")}>EPSS {(e.epss * 100).toFixed(e.epss < 0.01 ? 2 : 1)}% · p{Math.round(e.percentile * 100)}</span>}
                <span className="flex flex-wrap gap-1">{[...x.parts].slice(0, 3).map((id) => <Link key={id} to="/component/$id" params={{ id }} onClick={(ev) => ev.stopPropagation()} className="rounded-full border px-2 py-0.5 text-[11px] hover:border-primary/40">{name(id)}</Link>)}</span>
                <span className="ml-auto text-xs text-muted-foreground">{x.items.length===1?t("1 item"):t("{n} items", { n: x.items.length })} · {new Date(x.last).toLocaleDateString(LOCALE[lang], { day: "numeric", month: "short" })}</span>
                {x.description && <p className="w-full text-[12.5px] leading-relaxed text-foreground/80 group-open:line-clamp-none line-clamp-2">{x.description}</p>}
              </summary>
              {x.items.some(c=>inventory.has(c.item.id))&&<p className="mt-3 rounded-lg bg-primary/10 p-3 text-xs">{t("My ship")} · {[...new Set(x.items.flatMap(c=>Array.from(inventory.get(c.item.id)??[])))].join(", ")} · {t("Verify model and version in the advisory. A mention alone does not establish exposure.")}</p>}
              <div className="mt-2"><ItemList items={x.items} /></div>
            </details>
          ); })}
        </div>
      )}
    </div>
  );
}
