import { ResetFilters, SummaryStrip } from "@/components/WorkspaceDesign";
import { Ship as VesselIcon, Building2, Files, Network, ChevronDown } from "lucide-react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Headline } from "@/components/Headline";
import { useMemo, useState } from "react";
import { HistoricalArchive } from "@/components/HistoricalArchive";
import { Layers, Search } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState, Skeleton } from "@/components/Flag";
import { ItemList } from "@/components/intel/ItemList";
import { useFeed } from "@/lib/useFeed";
import { feedIncidents as incidents, feedClaims as unverifiedClaims } from "@/lib/intel";
import { shortSource } from "@/lib/plain";
import { LOCALE, useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/_authenticated/incidents")({
  head: () => ({ meta: [{ title: "Incidents — Maribly" }] }),
  validateSearch: (input:Record<string,unknown>):{archive?:"admiral"} =>
    input["archive"]==="admiral" ? {archive:"admiral"} : {},
  component: IncidentsPage,
});

function IncidentsPage() {
  const { t } = useI18n();
  const active = Route.useSearch().archive==="admiral";
  return <div className="page-read space-y-5">
    <PageHeader eyebrow={t("Read")} title={t("Incidents")} description={active
      ? t("Historical records are separate from News, live alerts and threat model gaps.")
      : t("Reported incidents by ship system or shore organisation. Unverified claims appear separately.")} />
    <nav className="flex flex-wrap gap-x-6 border-b text-sm font-medium" aria-label={t("Incidents")}>
      {([false,true] as const).map(history=><Link key={String(history)} to="/incidents" search={history?{archive:"admiral"}:{}}
        aria-current={active===history?"page":undefined}
        className={"inline-flex min-h-11 items-center gap-2 border-b-2 "+(history===active?"border-primary text-primary":"border-transparent text-muted-foreground hover:text-foreground")}>
        {history?t("Historical incident archives"):t("Current incidents")}
      </Link>)}
    </nav>
    {active?<HistoricalArchive/>:<CurrentIncidents/>}
  </div>;
}

function CurrentIncidents() {
  const { t, lang } = useI18n();
  const { cards, components, loading: fetching, readerLoading, error: feedError } = useFeed();
  const loading = fetching || (readerLoading && !feedError);
  const [q, setQ] = useState("");
  const [days, updateDays] = useState(()=>{try{const d=Number(sessionStorage.getItem("incident-window"));return [30,90,365].includes(d)?d:90;}catch{return 90;}});
  function setDays(d:number){updateDays(d);try{sessionStorage.setItem("incident-window",String(d));}catch{/* optional */}}
  const [scope, setScope] = useState<"all" | "ship" | "shore">("all");
  const all = useMemo(() => incidents(cards), [cards]);
  const claims = useMemo(() => unverifiedClaims(cards).filter((c) => Date.now() - Date.parse(c.date) <= days * 86400e3), [cards, days]);
  const name = (id: string) => components.find((c) => c.id === id)?.short_name || components.find((c) => c.id === id)?.name || id;
  const [picked,pick]=useState("");
  const needle=q.trim().toLowerCase();
  const filtered=all.filter(i=>Date.now()-Date.parse(i.last)<=days*86400e3 &&
    (scope==="all" || (scope==="shore")===i.shore) &&
    (!needle || [...i.sources,...i.techniques,...i.parts,...i.parts.map(name),...i.items.map(c=>c.item.title)].some(v=>v.toLowerCase().includes(needle))));
  const [sort,setSort]=useState("latest");
  const daysUTC=new Map<string,number>();
  for(const entry of filtered){const k=entry.last.slice(0,10);daysUTC.set(k,(daysUTC.get(k)??0)+1);}
  const chosen=daysUTC.has(picked)?picked:"";
  const shown=(chosen?filtered.filter(i=>i.last.slice(0,10)===chosen):filtered).slice().sort((a,b)=>
    (sort==="sources"?b.sources.length-a.sources.length:sort==="systems"?b.parts.length-a.parts.length:0)||b.last.localeCompare(a.last));
  const fmt = (d: string) => new Date(d).toLocaleDateString(LOCALE[lang], { day: "numeric", month: "short", year: "numeric" });
  return (
    <div className="space-y-5">
      {!loading&&!feedError&&<SummaryStrip items={[
        {label:t("Ship incidents"),value:shown.filter(i=>!i.shore).length,icon:VesselIcon},
        {label:t("Shore incidents"),value:shown.filter(i=>i.shore).length,icon:Building2,tone:"blue"},
        {label:t("Reports"),value:shown.reduce((sum,i)=>sum+i.items.length,0),icon:Files,tone:"green"},
        {label:t("Linked systems"),value:new Set(shown.flatMap(i=>[...i.parts])).size,icon:Network,tone:"amber"},
      ]}/>}
      <div className="flex flex-wrap items-start gap-3"><Link to="/map" className="desk-action">{t("Open incident map")} →</Link>
      <details className="min-w-[190px] flex-1 text-sm"><summary className="cursor-pointer py-2 text-muted-foreground">{t("How incidents are grouped")}</summary>
      <p className="mt-2 max-w-[90ch] text-[12.5px] text-muted-foreground">{t("Two kinds are listed: attacks on a ship's systems, and incidents at maritime organisations on shore (shipping companies, ports, terminals, shipyards). Incidents at other companies are not collected. Ransomware groups' own claims are kept apart below, as unverified.")}</p>
      </details></div>
      <div className="toolbar">
        <div className="relative min-w-[220px] flex-1"><Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Search incidents")} aria-label={t("Search incidents")} className="h-8 w-full rounded-md border bg-background pl-8 pr-2 text-[13px] outline-none focus:border-primary/50" /></div>
        <div className="seg-track" role="group" aria-label={t("Kind of incident")}>{([["all", "All"], ["ship", "Ship systems"], ["shore", "Shore & company"]] as const).map(([k, label]) => <button key={k} type="button" className="seg-btn" aria-pressed={scope === k} onClick={() => setScope(k)}>{t(label)}</button>)}</div>
        <div className="seg-track">{[30, 90, 365].map((d) => <button key={d} type="button" className="seg-btn" aria-pressed={days === d} onClick={() => setDays(d)}>{t("{n} days", { n: d })}</button>)}</div>
        <select aria-label={t("Sort")} className="desk-choice" value={sort} onChange={e=>setSort(e.target.value)}>
          <option value="latest">{t("Newest first")}</option><option value="sources">{t("Most sources")}</option><option value="systems">{t("Most linked systems")}</option>
        </select>
        {(needle||scope!=="all"||chosen||sort!=="latest"||days!==90)&&<ResetFilters onReset={()=>{setScope("all");pick("");setQ("");setSort("latest");setDays(90);}}/>}
        <span className="text-muted-foreground">{t("{n} incidents", { n: shown.length })}</span>
      </div>
      {filtered.length>0&&<details className="card-surface p-4 text-sm">
        <summary className="cursor-pointer font-medium">{t("Incident calendar")} {chosen&&" · "+chosen}</summary>
        <p className="my-2 text-xs text-muted-foreground">{t("Grouped by latest report date in UTC. Select a day to filter the list.")}</p>
        <div className="flex flex-wrap gap-2"><button className="rounded-lg border px-3 aria-pressed:bg-primary/15" aria-pressed={!chosen} onClick={()=>pick("")}>{t("All")}</button>
          {[...daysUTC].sort(([a],[b])=>b.localeCompare(a)).map(([d,n])=><button key={d} aria-pressed={chosen===d} onClick={()=>pick(d===chosen?"":d)} className="min-h-11 rounded-lg border px-3 text-xs hover:border-primary aria-pressed:border-primary aria-pressed:bg-primary/10">{d} <b className="ml-1 rounded bg-primary/15 px-1.5 py-1 text-primary">{n}</b></button>)}</div>
      </details>}
      {feedError ? <p role="alert" className="p-3 text-destructive">{feedError.message}</p> : loading ? <Skeleton className="h-80 rounded-xl" /> : !shown.length ? <div className="card-surface"><EmptyState title={t("No incidents in this period")}>{t("No analysed article reports an attack that actually happened in this time range.")}</EmptyState></div> : (
        <ol className="desk-timeline relative space-y-3 border-l border-border/70 pl-5">
          {shown.map((i) => (
            <li key={i.key} className="relative">
              <span aria-hidden className={`absolute -left-[27px] top-5 h-3 w-3 rounded-full border-2 border-background ${i.shore ? "bg-[#c9a36b]" : "bg-destructive"}`} />
              <details className="card-surface group p-4">
                <summary className="relative cursor-pointer list-none space-y-1.5 pr-6">
                <ChevronDown aria-hidden className="absolute right-0 top-0 size-4 text-muted-foreground group-open:rotate-180"/>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span className="font-mono">{i.first === i.last ? fmt(i.last) : `${fmt(i.first)} – ${fmt(i.last)}`}</span>
                    {i.items.length > 1 && <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-primary"><Layers className="h-3 w-3" />{t("{n} reports", { n: i.items.length })}</span>}
                    <span>{i.sources.slice(0, 3).map(shortSource).join(" · ")}{i.sources.length > 3 ? ` +${i.sources.length - 3}` : ""}</span>
                    {/\b(aircraft|aviation|airline|flight|airport)\b/i.test([i.lead.item.title,i.lead.item.ai_summary,i.lead.item.summary].join(" "))&&<span className="rounded-full bg-muted px-2 py-1 text-xs">{t("Aviation context")}</span>}
                {i.shore && <span className="rounded-full bg-[#b08a5a]/15 px-2 py-0.5 font-medium text-[#8a6a3e] dark:text-[#e0c49a]" title={t("An incident at a maritime organisation on shore (company or port IT), not an attack on a ship's systems")}>{t("Shore & company")}</span>}
                  </div>
                  <Link to="/news/$id" params={{ id: i.lead.item.id }} onClick={(e) => e.stopPropagation()} className="block text-[15px] font-semibold leading-snug hover:text-primary"><Headline title={i.lead.item.title} /></Link>
                  <p className="line-clamp-2 text-[14px] leading-relaxed text-foreground/75 group-open:line-clamp-none">{i.lead.item.ai_summary || i.lead.item.summary}</p>
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {i.parts.map((id) => <span key={id} className="rounded-full border border-[#f08a4b]/50 px-2 py-0.5 text-[11px]">{name(id)}</span>)}
                    {i.techniques.slice(0, 5).map((id) => <span key={id} className="rounded-full bg-muted px-2 py-0.5 font-mono text-[11px] text-muted-foreground">{id}</span>)}
                  </div>
                </summary>
                {i.items.length > 1 && <div className="mt-3 space-y-3 border-t pt-3">
                  <h4 className="text-sm font-semibold">{t("Compare sources by date")}</h4>
                  <ol className="grid gap-2 sm:grid-cols-2">{[...i.items].sort((a,b)=>a.date.localeCompare(b.date)).map(c=><li key={c.item.id} className="rounded-lg bg-muted/40 p-3 text-xs">
                    <p className="mb-1 text-muted-foreground">{fmt(c.date)} · {shortSource(c.source?.name)}</p>
                    <Link to="/news/$id" params={{id:c.item.id}} className="font-medium hover:text-primary">{c.item.title}</Link>
                    <a className="mt-2 block text-primary" href={c.item.url} target="_blank" rel="noopener noreferrer">{t("Open the original")} ↗</a></li>)}</ol>
                </div>}
              </details>
            </li>
          ))}
        </ol>
      )}
      {!loading && claims.length > 0 && scope !== "ship" && <details className="card-surface p-4">
        <summary className="cursor-pointer text-[14px] font-semibold">{t("Unverified ransomware claims against maritime organisations")} <span className="font-normal text-muted-foreground">({claims.length})</span></summary>
        <p className="mt-1.5 max-w-[90ch] text-[12.5px] text-muted-foreground">{t("What ransomware groups post on their leak sites, as indexed by ransomware.live. A claim is the group's word, not a confirmed incident, so it is not counted above.")}</p>
        <ul className="mt-3 divide-y text-[13px]">{claims.slice(0, 30).map((c) => <li key={c.item.id} className="flex flex-wrap items-baseline gap-x-3 py-2">
          <Link to="/news/$id" params={{ id: c.item.id }} className="min-w-0 flex-1 hover:text-primary hover:underline">{c.item.title.replace(/^Ransomware claim \(unverified\):\s*/i, "")}</Link>
          <span className="font-mono text-[11.5px] text-muted-foreground">{fmt(c.date)}</span></li>)}</ul>
      </details>}
    </div>
  );
}
