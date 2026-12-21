import { ResetFilters } from "@/components/WorkspaceDesign";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { headline } from "@/lib/headline";
import { incidentPeriod } from "@/lib/incidentPeriod";
import { useEffect, useMemo, useState, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { useRole } from "@/lib/useRole";
import { mapNews } from "@/lib/mapNews";
import type { AisSnapshot } from "@/lib/aisSnapshot";
import { supabase } from "@/integrations/supabase/client";
import { ArrowRight, ExternalLink, History, MapPin, MapPinned, X } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState, Skeleton } from "@/components/Flag";
import { RadarMap } from "@/components/story/RadarMap";
import { placeIn } from "@/lib/places";
import { useFeed } from "@/lib/useFeed";
import { groupByArea } from "@/lib/gnssMap";
import { PAST_INCIDENTS } from "@/lib/pastIncidents";
import { maritimeKeywordScore } from "@/lib/feed";
import type { FeedCard } from "@/lib/useFeed";
import { dominantType, EVENT_COLOR, EVENT_LABEL, EVENT_TYPES, eventType, isMapIncident, type EventType } from "@/lib/incidentMap";
import { memoBySnapshot } from "@/lib/memo";
import { feedIncidents as incidents } from "@/lib/intel";
import type { ScenarioKind } from "@/lib/scenario";
import { shortSource } from "@/lib/plain";
import { LOCALE, useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

type Filter = "all" | EventType;
export const Route = createFileRoute("/_authenticated/map")({
  head: () => ({ meta: [{ title: "Maritime incident map — Maribly" }] }),
  validateSearch: (s: Record<string, unknown>): { type?: EventType } => (EVENT_TYPES as string[]).includes(String(s["type"])) ? { type: s["type"] as EventType } : {},
  component: IncidentMapPage,
});

/** Text an item can be placed by: headline, summaries and the quotes its analysis kept as evidence. */
const placeText = (c: FeedCard) => [c.item.title, c.item.summary, c.item.ai_summary ?? "", ...(c.ext?.validated.ttps ?? []).map((x) => x.evidence_text), ...(c.ext?.validated.direct_components ?? []).map((x) => x.evidence_text)].join("\n");
const maritimeWords = (s: string) => maritimeKeywordScore(s).maritime;
const PAST_YEARS = `${PAST_INCIDENTS[0]!.date.slice(0, 4)}–${PAST_INCIDENTS[PAST_INCIDENTS.length - 1]!.date.slice(0, 4)}`;
const SCENARIO: Record<EventType, ScenarioKind> = { gnss: "gnss_jamming", ais: "ais_spoofing", satcom: "communication_denial", ship: "system_compromise", shore: "ransomware" };
type MapItem = { id: string; title: string; text: string; date: string; source: string | undefined; type: EventType; outlets:number; reports: number };

/** Where maritime cyber incidents and GNSS interference are reported. Areas come from names in the text only. */
const mapItems = memoBySnapshot((cards: FeedCard[]): MapItem[] => incidents(cards).flatMap((i) => {
    const text = i.items.map(placeText).join("\n");
    if (!isMapIncident(i.lead.item.title, text, i.lead.item.triage_criterion, maritimeWords)) return [];
    return [{ id: i.lead.item.id, title: headline(i.lead.item.title).text, text, date: i.last, source: i.lead.source?.name, type: eventType(text, i.shore), outlets:i.sources.length, reports: i.items.length }];
  }));

function IncidentMapPage() {
  const { t, lang } = useI18n();
  const { cards, loading: fetching, readerLoading, error: feedError } = useFeed();
  const loading = fetching || (readerLoading && !feedError);
  const { type } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const [news,setNews]=useState(false);
  const filter: Filter = news ? "all" : type ?? "all";
  const tint=(kind:EventType)=>news?"#147cb6":EVENT_COLOR[kind];
  const setFilter = (f: Filter) => navigate({ search: f === "all" ? {} : { type: f }, replace: true });
  const [controls,setControls]=useState(false);
  const [days, updateDays] = useState(()=>{try{const d=Number(sessionStorage.getItem("incident-window"));return [30,90,365].includes(d)?d:90;}catch{return 90;}});
  function setDays(d:number){updateDays(d);try{sessionStorage.setItem("incident-window",String(d));}catch{/* optional */}}
  const [tick,setTick]=useState(12);
  const [playing,setPlaying]=useState(false);
  const [density,setDensity]=useState(false);
  const [earth,setEarth]=useState(false);
  const [compare,setCompare]=useState(false);
  const [frameEnd]=useState(()=>Date.now());
  useEffect(()=>{
    if(!playing)return;
    if(tick>=12){setPlaying(false);return;}
    const timer=window.setTimeout(()=>setTick(n=>Math.min(12,n+1)),950);
    return ()=>window.clearTimeout(timer);
  },[playing,tick]);
  const [reportSearch,setReportSearch]=useState("");
  const [sel, setSel] = useState<string | null>(null);
  const { user } = Route.useRouteContext();
  // A second tab can briefly see a refresh started by another member.
  const chart = useRef<HTMLDivElement>(null);
  const {isOwner}=useRole();
  const [ships,setShips] = useState(false);
  const [region,setRegion]=useState<"auto"|"fi">("auto");
  const [now,setNow]=useState(()=>Date.now());
  const showShips=isOwner&&ships;
  useEffect(()=>{
    if(!showShips)return;
    const clock=window.setInterval(()=>setNow(Date.now()),15000);
    return ()=>window.clearInterval(clock);
  },[showShips]);
  const ais = useQuery({
    enabled: showShips,
    queryKey: ["ais-snapshot", user.id,region],
    staleTime: 50_000,
    refetchInterval: 60_000,
    refetchIntervalInBackground:false,
    retry: (count,error)=>error.message==="pending" && count<5,
    retryDelay: 5500,
    refetchOnWindowFocus: true,
    queryFn: async ({signal}): Promise<AisSnapshot> => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session || session.user.id !== user.id) throw new Error("session");
      const response = await fetch("/api/public/ais-snapshot"+(region==="fi"?"?region=fi":""), {
        headers: { Authorization: `Bearer ${session.access_token}` },
        cache: "no-store",signal,
      });
      if (response.status === 202) throw new Error("pending");
      if(!response.ok) throw new Error(response.status===401||response.status===403?"session":"upstream");
      return await response.json() as AisSnapshot;
    },
  });
  const sample=showShips?ais.data:undefined;
  const age=sample?Math.max(now,ais.dataUpdatedAt)-Date.parse(sample.at):Infinity;
  const vessels = sample && age < 5*60e3 ? sample.vessels : [];
  const aisTime = sample ? new Date(sample.at).toLocaleTimeString(LOCALE[lang], { hour: "2-digit", minute: "2-digit",second:"2-digit" }) : "";

  // One map item per incident (its reports merged): attacks that happened, as on the Incidents page, without product,
  // event and publication headlines, and only maritime ones.
  const incidentItems=mapItems(cards);
  const stories=mapNews(cards);
  const items = news ? stories : incidentItems;
  const totals=useMemo(()=>[incidentItems,stories].map(list=>incidentPeriod(list,frameEnd,days,12).now.length),[incidentItems,stories,days,frameEnd]);
  // Past incidents: a hand-picked list of well-documented cases, shown regardless of the period.
  const [showPast, setShowPast] = useState(false);
  const [pastSel, setPastSel] = useState<string | null>(null);
  const past = useMemo(() => (showPast ? PAST_INCIDENTS.filter((p) => filter === "all" || p.type === filter) : []), [showPast, filter]);
  const [historyPlay,playHistory]=useState(false);
  const position=past.findIndex(p=>p.id===pastSel);
  useEffect(()=>{
    if(!historyPlay)return;
    if(!showPast||position<0||position===past.length-1){playHistory(false);return;}
    const timer=window.setTimeout(()=>setPastSel(past[position+1]!.id),5200);
    return ()=>window.clearTimeout(timer);
  },[historyPlay,past,position,showPast]);
  const pastOpen = past.find((p) => p.id === pastSel) ?? null;
  const windowed=useMemo(()=>incidentPeriod(items,frameEnd,days,tick),[items,frameEnd,days,tick]);
  const {start:since,now:inPeriod}=windowed;
  const before=useMemo(()=>groupByArea(windowed.previous.filter(i=>filter==="all"||i.type===filter),since-days*86400e3),[windowed,filter,since,days]);
  const chartBins=useMemo(()=>incidentPeriod(items.filter(i=>filter==="all"||i.type===filter),frameEnd,days,12).bins,[items,filter,frameEnd,days]);
  const counts = useMemo(() => { const n = Object.fromEntries(EVENT_TYPES.map((k) => [k, 0])) as Record<EventType, number>; for (const i of inPeriod) n[i.type]++; return n; }, [inPeriod]);
  const g = useMemo(() => groupByArea(inPeriod.filter((i) => filter === "all" || i.type === filter), since), [inPeriod, filter, since]);
  const selected = g.areas.find((a) => a.area.id === sel) ?? null;
  const present = EVENT_TYPES.filter((k) => counts[k] > 0 && (filter === "all" || filter === k));
  // Every report in the period, newest first; a selected sea area narrows the list to that area.
  const shownItems = useMemo(() => {
    if(sel==="unknown") return g.unlocated;
    if (selected) return selected.items;
    const unique = new Map<string, MapItem>();
    for (const { items: group } of g.areas) for (const item of group) unique.set(item.id, item);
    for (const item of g.unlocated) unique.set(item.id, item);
    return [...unique.values()].sort((a, b) => b.date.localeCompare(a.date));
  }, [selected, g, sel]);
  const areaOf = useMemo(() => { const m = new Map<string, string[]>(); for (const { area, items: list } of g.areas) for (const i of list) m.set(i.id, [...(m.get(i.id) ?? []), area.name]); return m; }, [g]);
  const results=shownItems.filter(i=>!reportSearch.trim()||[i.title,i.source,news?"":t(EVENT_LABEL[i.type]),...(areaOf.get(i.id)??[]).map(a=>t(a))].join(" ").toLowerCase().includes(reportSearch.trim().toLowerCase()));
  const date = (d: string) => new Date(d).toLocaleDateString(LOCALE[lang], { day: "numeric", month: "short", year: "numeric" });
  const chip = (k: EventType) => <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-1.5 py-px text-[11px]" style={{ borderColor: `${EVENT_COLOR[k]}66` }}><span className="h-1.5 w-1.5 rounded-full" style={{ background: EVENT_COLOR[k] }} />{t(EVENT_LABEL[k])}</span>;

  return <div className="page-wide space-y-3 pb-8">
    <PageHeader eyebrow={t("Read")} title={t("Maritime incident map")} description={t("Area references only. One report can name several areas.")} />
    <div className="flex flex-wrap items-center gap-3">
      <div className="seg-track">
        {[false,true].map((mode,i)=><button type="button" className="seg-btn" key={i} aria-pressed={news===mode}
          onClick={()=>{setNews(mode);setPlaying(false);setTick(12);setSel(null);setReportSearch("");setPastSel(null);setShowPast(false);playHistory(false);if(type)setFilter("all");}}>
          {mode?t("Maritime news"):t("Incidents")} <span className="seg-count">{totals[i]}</span>
        </button>)}
      </div>
      <p className="min-w-[14rem] flex-1 text-xs text-muted-foreground">{news?t("Includes warnings and coverage beyond incidents. Pins show places named by publishers."):t("Analysed incident reports are grouped by event. Only named areas get pins.")}</p>
    </div>
    <div className="flex flex-wrap items-center gap-2 md:hidden">
      {!news&&<select aria-label={t("Kind of event")} value={filter} onChange={e=>{setSel(null);setPastSel(null);setFilter(e.target.value as Filter);}} className="h-11 min-w-0 flex-1 truncate rounded-xl border bg-card px-2 text-sm">
        <option value="all">{t("All")} · {inPeriod.length}</option>
        {EVENT_TYPES.map(k=><option key={k} value={k}>{t(EVENT_LABEL[k])} · {counts[k]}</option>)}
      </select>}
      <button type="button" className="min-h-11 rounded-xl border bg-card px-3 text-xs font-medium aria-expanded:border-primary" aria-expanded={controls} aria-controls="map-controls" onClick={()=>setControls(v=>!v)}>
        {t("Map layers")} · {t("{n} days",{n:days})} {controls?"⌃":"⌄"}
      </button>
    </div>
    <div id="map-controls" className={cn("flex-wrap items-center gap-2 md:flex",controls?"flex":"hidden")}>
      <div className={news?"hidden":"hidden md:contents"}><div className="seg-track" role="group" aria-label={t("Kind of event")}>
        <button type="button" className="seg-btn" aria-pressed={filter === "all"} onClick={() => { setSel(null);setPastSel(null);setFilter("all"); }}>{t("All")} <span className="seg-count">{inPeriod.length}</span></button>
        {EVENT_TYPES.map((k) => <button key={k} type="button" className="seg-btn" aria-pressed={filter === k} onClick={() => {setSel(null);setPastSel(null);setFilter(k);}}><span className="h-2 w-2 rounded-full" style={{ background: EVENT_COLOR[k] }} />{t(EVENT_LABEL[k])} <span className="seg-count">{counts[k]}</span></button>)}
      </div></div>
      <div className="seg-track" role="group" aria-label={t("Period")}>{[30, 90, 365].map((d) => <button key={d} type="button" className="seg-btn" aria-pressed={days === d} onClick={() => {setDays(d);setSel(null);setTick(12);setPlaying(false);}}>{t("{n} days", { n: d })}</button>)}</div>
      {!news&&<button type="button" aria-pressed={showPast} onClick={() => {setPastSel(null);setShowPast(!showPast);setSel(null);}} className={cn("inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[12.5px] transition-colors", showPast ? "border-[#e6c27a]/50 bg-[#e6c27a]/10 text-foreground" : "text-muted-foreground hover:text-foreground")}
        title={t("Well-documented incidents from public sources, shown regardless of the period")}><History className="h-3.5 w-3.5" />{t("Past incidents {years}", { years: PAST_YEARS })} <span className="seg-count">{PAST_INCIDENTS.filter(p=>filter==="all"||p.type===filter).length}</span></button>}
      {isOwner&&<button type="button" className="min-h-9 rounded-lg border px-3 text-xs font-medium aria-pressed:border-sky-400 aria-pressed:bg-sky-500/10" aria-pressed={ships} onClick={()=>{setNow(Date.now());setShips(!ships);}}>{t("AIS vessels")}{ships && vessels.length>0 ? " · "+vessels.length : ""}</button>}
      {([[density,setDensity, t("Report density")], [earth,setEarth,t("Satellite")], [compare,setCompare,t("Compare periods")]] as const).map(([v,set,label])=><button key={label} type="button" className="min-h-8 rounded-lg border px-3 text-xs font-medium aria-pressed:border-sky-400 aria-pressed:bg-sky-500/10" aria-pressed={v} onClick={()=>{set(!v);if(label===t("Compare periods")){setTick(12);setPlaying(false);}}}>{label}</button>)}
      {(news||days!==90||filter!=="all"||sel||tick!==12||showPast||density||earth||compare||ships||reportSearch)&&<ResetFilters onReset={()=>{
          setNews(false);setDays(90);setFilter("all");setSel(null);setPastSel(null);setTick(12);setPlaying(false);playHistory(false);setShowPast(false);
          setDensity(false);setEarth(false);setCompare(false);setShips(false);setRegion("auto");setReportSearch("");
        }}/>}
        {filter !== "all" && <Link to="/scenarios" search={{ s: SCENARIO[filter] }} className="ml-auto inline-flex items-center gap-1 text-[13px] text-primary hover:underline">{t("Scenario: {name}", { name: t(EVENT_LABEL[filter]) })}<ArrowRight className="h-3.5 w-3.5" /></Link>}
    </div>
    {showShips&&<section className="card-surface flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2 text-xs">
      <select aria-label={t("AIS source")} className="desk-choice" value={region} onChange={e=>setRegion(e.target.value==="fi"?"fi":"auto")}>
        <option value="auto">{t("Worldwide · Open Waters")}</option>
        <option value="fi">{t("Northern Baltic · Fintraffic")}</option>
      </select>
      <span role="status" className="inline-flex items-center gap-2 font-medium tabular-nums">
        <span className={cn("size-2 rounded-full",ais.isFetching?"animate-pulse bg-sky-500":vessels.length&&!sample?.stale&&age<120000&&!ais.error?"bg-emerald-500":"bg-amber-500")}/>
        {vessels.length ? <>{t("{n} vessels",{n:vessels.length})} · {aisTime} {(sample?.stale||age>=120000||ais.error)?t("Last known positions"):ais.isFetching?t("Updating positions"):null}</>
          : ais.isFetching?t("Receiving positions · allow up to 30 seconds"):ais.error?.message==="session"?t("Sign in again for AIS"):t("No recent positions available")}
      </span>
      <button type="button" className="desk-action disabled:opacity-50" onClick={()=>void ais.refetch()} disabled={ais.isFetching}>{t("Refresh AIS")}</button>
      <span className="text-muted-foreground">{t("Checks every minute while visible")}</span>
      {sample?.source==="openwaters.io"?<>
          <span className="inline-flex flex-wrap items-center gap-1">
            <a className="underline" target="_blank" rel="noreferrer" href="https://openwaters.io/ais/#license">Open Waters AIS</a>
            · {t("World sample · last 5 min at refresh")} {sample.partial && <strong className="text-amber-500">{t("Partial coverage")}</strong>}
          </span>
          <details className="text-muted-foreground">
            <summary className="cursor-pointer underline">{t("AIS data sources")}</summary>
            <div className="space-y-1 py-2 leading-5 [&_a]:underline">
              <p>{t("Positions are sampled and rounded. Not for navigation.")}</p>
              <p>Data: <a href="https://www.aishub.net/">AISHub contributors</a>. Source: <a href="https://www.digitraffic.fi/">Fintraffic / digitraffic.fi</a>, license <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>.</p>
              <p>Contains data under the <a href="https://data.norge.no/nlod/en/2.0">Norwegian Licence for Open Government Data (NLOD) 2.0</a> distributed by the <a href="https://www.kystverket.no/en/">Norwegian Coastal Administration</a>.</p>
              <p>Contains information from the <a href="https://openwaters.io/ais/faq/license/">Open Waters AIS volunteer database</a>, available under the <a href="https://opendatacommons.org/licenses/odbl/1-0/">Open Database License (ODbL) 1.0</a>.</p>
            </div>
          </details>
        </>:sample?.source==="digitraffic.fi"?<span className="basis-full text-muted-foreground">
        {sample.fallback&&t("Global feeds unavailable. Regional coverage only.")} <a className="underline" target="_blank" rel="noreferrer" href="https://www.digitraffic.fi/en/marine-traffic/">Fintraffic / digitraffic.fi</a> · <a className="underline" target="_blank" rel="noreferrer" href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> · {t("Northern Baltic · last 15 minutes · rounded positions without vessel IDs")}
      </span>:sample&&<span className="text-muted-foreground">{t("Backup")} · aisstream.io · {t("20-second sample")}</span>}
    </section>}
    {showPast&&past.length>0&&<section className="card-surface space-y-2 border-amber-400/40 p-3 text-xs">
      <div className="flex flex-wrap items-center gap-3"><button type="button" className="lab-button" aria-pressed={historyPlay} onClick={()=>{setPlaying(false);setSel(null);if(position<0||position===past.length-1)setPastSel(past[0]!.id);playHistory(!historyPlay);}}>{t(historyPlay?"Pause":"Historical replay")}</button>
      <input type="range" min={0} max={past.length-1} aria-label={t("Past incident")} className="min-w-20 flex-1 accent-amber-400" value={Math.max(0,position)} onChange={e=>{playHistory(false);setPastSel(past[+e.target.value]!.id);}}/>
      <span>{position+1} / {past.length}</span></div>
      {pastOpen&&<a className="block font-semibold text-primary" href={pastOpen.source.url} target="_blank" rel="noopener noreferrer">{pastOpen.date} · {pastOpen.title} ↗</a>}
      <p className="text-muted-foreground">{t("Archive in date order. Markers indicate named areas, not vessel tracks.")}</p>
    </section>}
    {!loading&&!feedError&&<div className="card-surface flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 text-xs">
      <button type="button" className="min-h-9 rounded-lg bg-primary/10 px-3 font-semibold text-primary" aria-pressed={playing} onClick={()=>{playHistory(false);setSel(null);setCompare(false);if(tick===12)setTick(0);setPlaying(!playing);}}>{playing?t("Pause"):t("Play timeline")}</button>
      <span className="tabular-nums">{date(new Date(since).toISOString())} – {date(new Date(windowed.cutoff).toISOString())}</span>
      <div className="min-w-[155px] flex-1"><div className="flex h-4 items-end gap-1" aria-hidden>{chartBins.map((v,i)=><span key={i} style={{height:Math.max(2,16*v/Math.max(1,...chartBins))}} className={cn("flex-1 rounded-t-sm",i<tick?"bg-primary/60":"bg-muted-foreground/30")}/>)}</div>
        <input type="range" min="0" max="12" value={tick} onChange={e=>{setPlaying(false);setCompare(false);setSel(null);setTick(+e.target.value);}} aria-label={t("Reports through date")} aria-valuetext={date(new Date(windowed.cutoff).toISOString())} className="block h-4 w-full accent-primary"/></div>
      {tick<12&&<button type="button" className="p-2 text-primary" onClick={()=>{setTick(12);setPlaying(false);}}>{t("Full period")}</button>}
    </div>}
    {compare&&!loading&&<div className="card-surface flex flex-wrap items-center gap-4 p-4 text-sm">
      <div><p className="text-xs text-muted-foreground">{t("Previous {n} days",{n:days})} → {t("Selected period")}</p><strong className="text-xl tabular-nums">{before.total} → {g.total}</strong></div>
      {[...new Set([...g.areas,...before.areas].map(a=>a.area.id))].map(id=>{
        const current=g.areas.find(a=>a.area.id===id),prior=before.areas.find(a=>a.area.id===id);
        return <span key={id} className="rounded-lg bg-muted px-3 py-1.5 text-xs">{t((current??prior)!.area.name)} <b>{prior?.items.length??0} → {current?.items.length??0}</b></span>;
      })}
    </div>}
    {earth&&<p className="text-xs text-muted-foreground">{t("NASA Blue Marble · reference imagery, not live coverage")}</p>}
    {feedError ? <p role="alert" className="p-3 text-destructive">{feedError.message}</p> : loading ? <Skeleton className="aspect-[1000/386] w-full rounded-xl max-sm:aspect-[560/386]" /> : <div ref={chart} className="desk-chart card-surface scroll-mt-20 overflow-hidden p-0">
      {!news && !g.total && days===30 && <button type="button" className="mb-2 rounded-lg border bg-card px-3 py-2 text-sm text-primary hover:underline" onClick={()=>{setDays(90);setSel(null);setTick(12);setPlaying(false);}}>{t("No incidents in this view. Show 90 days")} →</button>}
            <div className="desk-chart-head">
        <MapPinned size={17} aria-hidden/><strong className="min-w-0">{news?t("{n} stories",{n:g.total}):t("{n} incidents",{n:g.total})}
              {g.total>0 && <span className="ml-2 inline-block text-xs font-normal text-muted-foreground">{t("{a} of {b} located",{a:g.total-g.unlocated.length,b:g.total})}</span>}
            </strong>
        <select className="desk-choice" aria-label={t("Sea area")} value={sel==="unknown"?"unknown":selected?.area.id??""} onChange={e=>{setSel(e.target.value||null);setPastSel(null);setPlaying(false);}}>
          <option value="">{t("All areas")}</option>
          {!!g.unlocated.length&&<option value="unknown">{t("No recognised area")} ({g.unlocated.length})</option>}
          {g.areas.map(({area,items:list})=><option key={area.id} value={area.id}>{t(area.name)} ({list.length})</option>)}
        </select>
        {g.total>0&&<a className="desk-action" href="#area-reports">{t("View reports")} ↓</a>}
      </div>
      <RadarMap density={density} earth={earth} stableFrame={tick<12||playing} ariaLabel={news?t("Maritime news"):t("World map of maritime incident reports by sea area")} selected={selected?.area.id ?? null} onSelect={(id) => {setPlaying(false); setSel(id === sel ? null : id);}}
        vessels={vessels}
        hud={vessels.length ? (sample?.source==="openwaters.io"?"Open Waters AIS · "+aisTime:t("AIS snapshot · {time}",{time:aisTime})) : t("Coastline · Natural Earth")}
        onOpenItem={(id) => navigate({ to: "/news/$id", params: { id } })}
        past={past.map((p) => ({ id: p.id, title: p.title, year: p.date.slice(0, 4), lat: p.lat, lon: p.lon, color: EVENT_COLOR[p.type] }))} selectedPast={pastSel} onOpenPast={id=>{setPastSel(id);requestAnimationFrame(()=>document.getElementById("incident-case")?.scrollIntoView({block:"nearest"}));}}
        labels={{ zoomIn: t("Zoom in"), zoomOut: t("Zoom out"), reset: t("Show the whole world"), hint: t("Zoom with + and − or pinch. Drag to move.") }}
        contacts={g.areas.map(({ area, items: list }) => ({ id: area.id, label: t(area.name), lat: area.lat, lon: area.lon, count: list.length, color: tint(dominantType(list)),
          items: list.map((i) => { const pl = placeIn(`${i.title}\n${i.text}`, area.id); return { id: i.id, title: i.title, stamp:i.date.slice(0,10), source:i.source, color: tint(i.type), lat: pl?.lat ?? area.lat, lon: pl?.lon ?? area.lon, place: pl?.name ?? null }; }) }))} />
      {/* Legend: only the kinds that are on the map now */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t px-4 py-2 text-[11.5px] text-muted-foreground">
        <span className="font-semibold text-foreground">{t("{a} in a named sea area", {a:g.total-g.unlocated.length})}</span>{g.unlocated.length>0&&<a className="font-medium text-primary underline underline-offset-2" href="#area-reports" onClick={()=>{setSel("unknown");setPlaying(false);setReportSearch("");}}>{t("{n} without a location", {n:g.unlocated.length})} ↓</a>}
        {density&&<span>{t("Larger halos indicate more reports, not a larger affected area.")}</span>}
        {!news&&present.map((k) => <span key={k} className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: EVENT_COLOR[k] }} />{t(EVENT_LABEL[k])}</span>)}
        {showPast && <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rotate-45 border border-[#e6c27a]" />{t("Past incident (public source)")}</span>}
        {vessels.length > 0 && <span className="inline-flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-[#9cefff]" />{t("AIS vessels")}</span>}
      </div>
    </div>}
    {selected&&<section aria-live="polite" className="card-surface p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2"><h3 className="font-semibold">{t(selected.area.name)}</h3>
        <span className="text-xs text-muted-foreground">{date(new Date(since).toISOString())} – {date(new Date(windowed.cutoff).toISOString())}</span></div>
      <p className="mt-2 text-sm">{news?t("{n} stories",{n:selected.items.length}):selected.items.length===1?t("One incident group · {type}",{type:t(EVENT_LABEL[selected.items[0]!.type])}):t("{n} grouped incidents from {r} articles. The most frequent category is {type}.",{n:selected.items.length,r:selected.items.reduce((s,i)=>s+i.reports,0),type:t(EVENT_LABEL[dominantType(selected.items)])})}</p>
      <p className="mt-2 text-xs text-muted-foreground">{t("Named locations are text references. Multiple sources can repeat the same account.")}</p>
    </section>}
    {pastOpen && <section id="incident-case" className="card-surface relative overflow-hidden border-[#e6c27a]/40 p-4">
      <button type="button" onClick={() => setPastSel(null)} aria-label={t("Close")} className="absolute right-3 top-3 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"><X className="h-4 w-4" /></button>
      <div className="flex flex-wrap items-center gap-2 text-[12px] text-muted-foreground"><History className="h-3.5 w-3.5 text-[#c9a35a]" /><span className="font-medium text-foreground/80">{t("Past incident")}</span><span className="font-mono">{pastOpen.date}</span><span aria-hidden="true">·</span><span>{pastOpen.place}</span>{chip(pastOpen.type)}</div>
      <h3 className="mt-1.5 pr-8 text-[16px] font-semibold">{pastOpen.title}</h3>
      <p className="mt-1 max-w-[80ch] text-[13.5px] leading-relaxed text-foreground/85">{pastOpen.summary}</p>
      <div className="mt-2.5 flex flex-wrap items-center gap-4 text-[13px]">
        <a href={pastOpen.source.url} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-primary hover:underline">{t("Source: {name}", { name: pastOpen.source.name })}<ExternalLink className="h-3.5 w-3.5" /></a>
        <Link to="/scenarios" search={{ s: SCENARIO[pastOpen.type] }} className="inline-flex items-center gap-1 text-primary hover:underline">{t("Scenario: {name}", { name: t(EVENT_LABEL[pastOpen.type]) })}<ArrowRight className="h-3.5 w-3.5" /></Link>
      </div>
      <p className="mt-2 text-[11.5px] text-muted-foreground">{t("Written from the linked public source; it was not collected or analysed by Maribly's pipeline.")}</p>
    </section>}
    {!loading && g.total > 0 && <div id="area-reports" className="grid scroll-mt-24 gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <section className="card-surface overflow-hidden">
        <h3 className="flex flex-wrap items-center gap-2 border-b px-4 py-2.5 text-[14px] font-semibold"><MapPinned className="h-4 w-4 text-muted-foreground" />
          {sel==="unknown"?t("No recognised area"):selected && sel ? t(selected.area.name) : t("Latest reports")} <span className="text-[12px] font-normal text-muted-foreground">({results.length})</span>
          {sel && <button type="button" onClick={() => setSel(null)} className="ml-auto text-[12.5px] font-normal text-primary hover:underline">{t("Show all areas")}</button>}</h3>
        <div className="desk-inline"><input type="search" aria-label={t("Search reports")} placeholder={t("Search reports")} value={reportSearch} onChange={e=>setReportSearch(e.target.value)}/>
          {reportSearch&&<button type="button" className="desk-action" onClick={()=>setReportSearch("")}>{t("Clear")}</button>}</div>
          {!results.length && <p className="px-4 pb-4 text-sm text-muted-foreground">{t("No matching results")}</p>}
          <ul className="divide-y">{results.map((i) => <li key={i.id}>
          <Link to="/news/$id" params={{ id: i.id }} className="group flex items-start gap-3 px-4 py-3 hover:bg-muted/50">
            <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ring-4" style={{ background: tint(i.type), ["--tw-ring-color" as string]: `${tint(i.type)}26` }} />
            <span className="min-w-0 flex-1">
              <span className="block text-[14px] font-medium leading-snug group-hover:text-primary">{i.title}</span>
              <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-muted-foreground">
                {selected&&<span className="rounded border px-1.5 py-0.5">{placeIn(i.text,selected.area.id)?.name??t("Area reference")}</span>}
                <span style={{ color: tint(i.type) }}>{news?t("Maritime news"):t(EVENT_LABEL[i.type])}</span><span aria-hidden="true">·</span>
                <span>{areaOf.get(i.id)?.map((a) => t(a)).join(", ") || t("No recognised area")}</span><span aria-hidden="true">·</span>
                <span>{shortSource(i.source).split(" · ")[0]}{i.outlets>1?" · "+t("{n} outlets",{n:i.outlets}):""}</span><span aria-hidden="true">·</span><span className="tabular-nums">{date(i.date)}</span>
              </span>
            </span>
          </Link></li>)}</ul>
      </section>
      <aside className="card-surface self-start overflow-hidden">
        <h3 className="flex items-center gap-2 border-b px-4 py-2.5 text-[13.5px] font-semibold"><MapPin className="h-4 w-4 text-muted-foreground" />{t("Sea areas and ports")}</h3>
        <ul className="divide-y text-[13px]">{g.areas.map(({ area, items: list }) => <li key={area.id}><button type="button" onClick={() => {setSel(sel === area.id ? null : area.id);chart.current?.scrollIntoView({block:"nearest"});}} aria-pressed={sel === area.id} className={cn("flex w-full items-center gap-2 px-4 py-2 text-left hover:bg-muted/60", sel === area.id && "bg-muted font-medium")}>
          <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: tint(dominantType(list)) }} />
          <span className="min-w-0 flex-1 truncate">{t(area.name)}</span><span className="rounded-full bg-muted px-2 text-[11.5px] font-semibold tabular-nums">{list.length}</span></button></li>)}
          {g.unlocated.length > 0 && <li><button type="button" aria-pressed={sel==="unknown"} className="flex w-full items-center gap-2 px-4 py-2 text-left text-muted-foreground hover:bg-muted/60 aria-pressed:bg-muted" onClick={()=>{setSel(sel==="unknown"?null:"unknown");setPlaying(false);setReportSearch("");}}><span className="h-2 w-2 shrink-0 rounded-full border border-muted-foreground/60" /><span className="min-w-0 flex-1 truncate">{t("No recognised area")}</span><span className="rounded-full bg-muted px-2 text-[11.5px] tabular-nums">{g.unlocated.length}</span></button></li>}
        </ul>
      </aside>
    </div>}
    {!loading && !g.total && <div className="card-surface"><EmptyState title={t("Nothing reported in this period")}>{t("Try a longer period or another kind of event.")}</EmptyState></div>}
    {showShips && <p className="text-xs text-muted-foreground">{t("AIS positions are a sample. Proximity does not link a vessel to an incident.")}</p>}
    <details className="text-sm"><summary className="cursor-pointer font-medium">{t("Map data and limitations")}</summary>
    <p className="my-2 text-xs text-muted-foreground">{t("Coastline · Natural Earth")} · {t("Area references only. One report can name several areas.")} {t("At close range, a solid pin marks a named place and a dashed ring a sea area. Both are approximate.")} · <a className="underline" href="https://www.naturalearthdata.com/" target="_blank" rel="noreferrer">Natural Earth 1:110m</a> · NASA GIBS</p>
    <p className="text-[11.5px] text-muted-foreground">{t("News items are the attacks on the Incidents page (reports of the same event merged), without product, event and webinar headlines; items admitted only for shared technology must concern ships, ports or the sea. Past incidents are a hand-picked list of well-documented cases with their public sources. Research papers and ransomware groups' unverified claims are not placed on the map.")}</p>
    </details>
  </div>;
}
