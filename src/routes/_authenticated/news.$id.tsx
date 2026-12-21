import { versionedTitle } from "@/lib/paperExamples";
import { isMemberView } from "@/lib/accessMode";
import { readArticle } from "@/lib/memberView";
import { isSectorTrend } from "@/lib/readerSignals";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Headline } from "@/components/Headline";
import { headline, plainText } from "@/lib/headline";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, BellPlus, BellRing, ExternalLink, Loader2, Play, RotateCcw, ShieldCheck, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useFeed } from "@/lib/useFeed";
import { SameStory } from "@/components/SameStory";
import { fetchEdges, type Review } from "@/lib/data";
import { processNext } from "@/lib/feed.functions";
import { useRole } from "@/lib/useRole";
import { buildAttackPath } from "@/lib/attackPath";
import { AttackPathPanel } from "@/components/feed/AttackPathPanel";
import { reportDetailOptions } from "@/components/feed/ReadingPane";
import { ArticleSource, LinkedSystems } from "@/components/feed/NewsSections";
import { noveltyFindings, reverifyEvidence, type ValidatedTtp } from "@/lib/analysis";
import { useNovelty } from "@/lib/useNovelty";
import { BADGE_OF } from "@/lib/intelPath";
import { contentDepth, DEPTH_HINT, newsKind, NEWS_KIND_HINT, NEWS_KIND_LABEL, relatedComponents, type NewsKind } from "@/lib/newsKind";
import { useIsDark } from "@/lib/useIsDark";
import { shortSource } from "@/lib/plain";
import { Badge, EmptyState, Mono, Skeleton } from "@/components/Flag";
import { ReviewControl } from "@/components/ReviewControl";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ShipIntel } from "@/components/ship/ShipScene";
import { ScenarioPanel } from "@/components/feed/ScenarioPanel";
import { GlossaryText, UrgencyPill } from "@/components/story/Story";
import { shipImpact } from "@/lib/shipImpact";
import { useAlerts } from "@/lib/useAlerts";
import { SourceTrail } from "@/components/feed/SourceTrail";
import { ReportAnalysis } from "@/components/feed/ReportAnalysis";
import { NewsHeroImage, NewsThumbImage, useImageFit } from "@/components/feed/NewsImage";
import { pickScenarios, scenarioArticleInput, SCENARIOS } from "@/lib/scenario";
import { useIsPhone } from "@/lib/useIsPhone";
import { LOCALE, useI18n, useT } from "@/lib/i18n";
import { lazyChunk } from "@/lib/lazyChunk";
import { SceneBoundary } from "@/components/ship/SceneBoundary";
import { Maximize2, Minimize2, ChevronDown, Ship as ShipIcon } from "lucide-react";
import { ArticleActions, Publisher, LinkedSummary, KeepReading } from "@/components/feed/ArticleReader";
import { isUnverifiedClaim } from "@/lib/feedViews";
import { isMuted } from "@/lib/feedQuery";
import { fetchMutes } from "@/lib/feedStore";
import { readerStory } from "@/lib/shipThreat";
import { storyIndex, collapseStories } from "@/lib/storyCards";
const ShipScene = lazyChunk(() => import("@/components/ship/ShipScene"));

export const Route = createFileRoute("/_authenticated/news/$id")({
  head: () => ({ meta: [{ title: "News — Maribly" }, { name: "description", content: "What happened, which part of the ship it relates to, why, and where it came from." }] }),
  validateSearch: (search: Record<string, unknown>): { view?: "analysis" } => (search["view"] === "analysis" ? { view: "analysis" } : {}),
  component: NewsView,
});

const EVIDENCE_TYPE: Record<string, string> = { observed_activity: "observed attack", vulnerability: "vulnerability", guidance_or_mitigation: "guidance", hypothetical_threat: "hypothetical" };
function useMedia(q: string) {
  const [m, setM] = useState(false);
  useEffect(() => { const mq = matchMedia(q); setM(mq.matches); const f = () => setM(mq.matches); mq.addEventListener("change", f); return () => mq.removeEventListener("change", f); }, [q]);
  return m;
}
const KIND_TONE = { observed_attack: "mismatch", vulnerability: "direct", guidance: "info", hypothetical: "inferred", security: "direct", general: "neutral", pending: "neutral" } as const;

function NewsView() {
  const { id } = Route.useParams();
  const { view } = Route.useSearch();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { cards, components, loading } = useFeed();
  const card = cards.find((c) => c.item.id === id);
  const reportId = card?.item.report_id ?? "";
  const imageFit = useImageFit(card?.item.image_url);
  const report = useQuery({ ...reportDetailOptions(reportId), enabled: !!reportId });
  const edgesQ = useQuery({ queryKey: ["edges"], queryFn: fetchEdges });
  const nov = useNovelty(!loading);
  const dark = useIsDark();
  const phone = useIsPhone();
  const selected = useQuery({queryKey:["workspace-detail",reportId],enabled:isMemberView() && !!reportId,queryFn:()=>readArticle(reportId)});
  const e = selected.data?.extraction ?? card?.ext;
  const v = useMemo(() => (e && report.data ? reverifyEvidence(e.validated, report.data.content) : e?.validated), [e, report.data]);
  const kind = card && isSectorTrend(card.item.title) ? "security" : newsKind(v);
  const depth = contentDepth(card?.source);
  const rel = useMemo(() => relatedComponents(v), [v]);
  const findings = useMemo(() => (v && e && nov ? noveltyFindings(v, e.propagation, nov.idx, nov.resolve, nov.equiv, true) : []), [v, e, nov]);
  const reviews = useQuery({ enabled: !isMemberView() && !!e, queryKey: ["reviews", e?.id], queryFn: async () => { const r = await supabase.from("expert_reviews").select("*").eq("extraction_id", e!.id); if (r.error) throw r.error; return r.data as Review[]; } });
  const name = (cid: string) => components.find((c) => c.id === cid)?.name ?? cid;
  const [sel, setSel] = useState<string | null>(null);
  const [context,setContext]=useState(false);
  const [showAll,setShowAll]=useState(false);
  const [pinPage,setPinPage]=useState(0);
  const [expanded,setExpanded]=useState(false);
  const [screen,setScreen]=useState(false);
  const frame=useRef<HTMLElement>(null);
  const shipNodes=useMemo(()=>components.map(({id,name})=>({id,name})),[components]);
  const systems=useMemo(()=>shipNodes.filter(n=>rel.evidence.includes(n.id)||rel.mentioned.includes(n.id)),[shipNodes,rel]);
  const muteQuery=useQuery({queryKey:["mutes"],queryFn:fetchMutes});
  const reading=useMemo(()=>{
    const list=cards.filter(c=>readerStory(c)&&!isUnverifiedClaim(c)&&!isMuted(c,muteQuery.data??[],"all"))
      .sort((a,b)=>b.date.localeCompare(a.date));
    const {leads,also}=collapseStories(list,storyIndex(cards));
    const at=leads.findIndex(c=>c.item.id===id||also.get(c.item.id)?.some(x=>x.item.id===id));
    const next=at<0?leads[0]:leads[at+1]??(leads.length>1?leads[0]:undefined);
    return {next,leads};
  },[cards,muteQuery.data,id]);
  useEffect(()=>{setContext(false);setShowAll(false);setPinPage(0);setExpanded(false);setSel(null);setScreen(false);setCorrect(false);setHeld(null);},[id]);
  useEffect(()=>{
    const change=()=>setScreen(!!frame.current && document.fullscreenElement===frame.current);
    const escape=(event:KeyboardEvent)=>{if(event.key==="Escape")setScreen(false);};
    document.addEventListener("fullscreenchange",change);
    window.addEventListener("keydown",escape);
    return ()=>{document.removeEventListener("fullscreenchange",change);window.removeEventListener("keydown",escape);};
  },[]);
  useEffect(()=>{
    if(!screen)return;
    const before=document.body.style.overflow;
    document.body.style.overflow="hidden";
    return ()=>{document.body.style.overflow=before;};
  },[screen]);
  const exitScreen=()=>{
    if(document.fullscreenElement===frame.current && document.fullscreenElement) void document.exitFullscreen().catch(()=>{});
    setScreen(false);
  };
  const fullScreen=()=>{
    if(screen){exitScreen();return;}
    setScreen(true);
    if(frame.current?.requestFullscreen)void frame.current.requestFullscreen().catch(()=>setScreen(true));
  };
  const [correct, setCorrect] = useState(false);
  const [webgl, setWebgl] = useState(true);
  const [resetKey, setResetKey] = useState(0);
  useEffect(() => { try { const c = document.createElement("canvas"); setWebgl(!!(c.getContext("webgl2") || c.getContext("webgl"))); } catch { setWebgl(false); } }, []);

  // Opening an unanalysed relevant item starts its analysis once; nobody has to approve it.
  const run = useServerFn(processNext);
  const [analysing, setAnalysing] = useState(false);
  const [held, setHeld] = useState<string | null>(null);
  const started = useRef("");
  // Opening an item starts its analysis quietly; if the daily limit or a pause stops it, say so in the card
  // instead of popping a notification at someone who only wanted to read.
  const analyse = async (auto = false) => {
    setAnalysing(true);
    try {
      const r = await run({ data: { itemId: id } });
      if ("done" in r && r.done) { setHeld(r.reason); if (!auto) toast.info(r.reason); }
      else if ("ok" in r && !r.ok) toast.error(r.error ?? "Analysis failed");
    } catch (err) { if (auto) setHeld((err as Error).message); else toast.error((err as Error).message); }
    finally { setAnalysing(false); qc.invalidateQueries({ queryKey: ["feed_items"] }); qc.invalidateQueries({ queryKey: ["extractions"] }); qc.invalidateQueries({ queryKey: ["reports"] }); }
  };
  // Only the owner's visits spend AI; everyone else gets the analysis from the shared scheduled run.
  const { isOwner, loading: roleLoading } = useRole();
  useEffect(() => {
    if (!card || started.current===id || roleLoading) return;
    if (isOwner && !card.item.report_id && card.item.status === "relevant") { started.current=id; void analyse(true); }
    if (isOwner && !card.item.is_read) void supabase.from("feed_items").update({ is_read: true }).eq("id", id);
  }, [card?.item.id, roleLoading]); // eslint-disable-line react-hooks/exhaustive-deps

  const intel = useMemo<ShipIntel | null>(() => {
    if (!v || !e) return null;
    const lit = new Set([...rel.evidence, ...rel.mentioned]);
    if (!lit.size) return null;
    const cardsMap = new Map([...lit].map((cid) => {
      const ts = v.ttps.filter((t) => t.id_valid !== false && (t.component_ids?.length ? t.component_ids.includes(cid) : true));
      return [cid, { badge: rel.evidence.includes(cid) ? "security evidence" : "mentioned", techniques: ts.map((t) => `${t.id} ${t.official_name ?? t.name}`), cves: rel.evidence.includes(cid) ? v.cves.map((c) => c.id) : [] }];
    }));
    return { litDirect: lit, mentioned: new Set(rel.mentioned), inferred: new Map(e.propagation.map((p) => [p.component_id, { relation: "depends on", depth: p.depth, via: p.from_component_id }])), showInferred: context && e.propagation.length>0,
      inferredEdges: new Map(e.propagation.map((p) => [p.component_id, p.path[p.path.length - 2] ?? p.from_component_id])), links: [], cards: cardsMap, focus: sel };
  }, [v, e, rel, context, sel]);

  const attackPath = useMemo(() => (v && e ? buildAttackPath(v, e.propagation, Object.fromEntries(components.map((c) => [c.id, c.baseline_mitigations ?? []]))) : null), [v, e, components]);
  // Attack path replay on the ship: one phase every few seconds, arrows growing along the path (camera follows),
  // cumulative, then the dependency reach.
  const [replay, setReplay] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const replaySteps = attackPath ? attackPath.stages.length + (attackPath.reach.length ? 1 : 0) : 0;
  useEffect(() => {
    if (!playing || replay == null) return;
    if (replay >= replaySteps - 1) { setPlaying(false); return; }
    const t = setTimeout(() => setReplay((r) => (r == null ? r : r + 1)), 3800);
    return () => clearTimeout(t);
  }, [playing, replay, replaySteps]);
  useEffect(() => { setReplay(null); setPlaying(false); }, [id]);
  const playPath = () => { setExpanded(true); setShowAll(false); setSel(null); setReplay(0); setPlaying(true); if (phone) requestAnimationFrame(()=>document.getElementById("news-ship")?.scrollIntoView({block:"start"})); };
  const stopPath = () => { setPlaying(false); setReplay(null); };
  const shipIntel = useMemo<ShipIntel | null>(() => {
    if (replay == null || !intel || !attackPath) return intel;
    const upto = attackPath.stages.slice(0, Math.min(replay, attackPath.stages.length - 1) + 1);
    const lit = new Set(upto.flatMap((st) => st.parts));
    const stage = attackPath.stages[replay];
    return { ...intel, litDirect: lit, mentioned: new Set(), showInferred: replay >= attackPath.stages.length, focus: stage?.parts[0] ?? null,
      flow: { step: replay, stages: attackPath.stages.map((st) => st.parts), reach: attackPath.reach.map((r) => ({ id: r.id, via: r.via })) } };
  }, [replay, intel, attackPath]);
  const evidenceList = useMemo(() => {
    if (!v) return [] as string[];
    const all = [...v.direct_components, ...v.cves].filter((x) => x.evidence_verified).map((x) => x.evidence_text.trim());
    for (const t of v.ttps.filter((t) => t.evidence_verified)) all.push(...(t.evidence_sentences ?? [t.evidence_text]));
    return [...new Set(all.map(q=>q.trim()).filter(Boolean))];
  }, [v]);
  // Hypothetical scenario: chosen by fixed rules from the stored text and mapping, never by the AI.
  const scenarios = useMemo(() => {
    if (!card || !v) return [];
    return pickScenarios(scenarioArticleInput(card.item, rel, v));
  }, [card, v, rel]);
  const [activeEv, setActiveEv] = useState<number | null>(null);
  const chapters=useMemo(()=>{
    const byQuote=new Map<number,string>();
    for(const d of v?.direct_components??[]){
      if(!d.evidence_verified || !systems.some(c=>c.id===d.component_id))continue;
      const i=evidenceList.indexOf(d.evidence_text.trim());
      if(i>=0 && (!byQuote.has(i)||d.component_id===sel))byQuote.set(i,d.component_id);
    }
    return byQuote;
  },[v,evidenceList,systems,sel]);
  const impact = useMemo(() => (card && v ? shipImpact(card.item, kind, v, components, card.kev) : null), [card, kind, v, components]);
  const [playSignal, setPlaySignal] = useState(0);
  // The replay is opened on demand (it is long); opening it starts it.
  const [scnOpen, setScnOpen] = useState(false);
  useEffect(() => { setScnOpen(false); setPlaySignal(0); }, [id]);
  const openScenario = () => { exitScreen(); setScnOpen(true); setPlaySignal((n) => n + 1); requestAnimationFrame(() => document.getElementById("news-scenario")?.scrollIntoView({ block: "start" })); };
  // Other analysed news on the main part, newest first.
  const related = useMemo(() => {
    const main=rel.evidence[0];
    const others=reading.leads.filter(c=>c.item.id!==id && c.item.id!==reading.next?.item.id);
    return others.filter(c=>main ? c.direct.some(d=>d.id===main&&d.confidence>=.6) :
      c.item.triage_criterion===card?.item.triage_criterion && c.source?.kind===card?.source?.kind).slice(0,3);
  },[reading,card,id,rel.evidence]);
  // On wide screens the ship sits beside the text and turns to the part whose chapter is in the middle of the screen.
  const wideRead = useMedia("(min-width: 1024px)");
  const replayRef = useRef<number | null>(null);
  replayRef.current = replay;
  const chapterKey = [...rel.evidence, ...rel.mentioned].join(",");
  const manualUntil=useRef(0);
  useEffect(() => {
    if (!wideRead || !chapterKey || view==="analysis") return;
    const els = [...document.querySelectorAll<HTMLElement>("[data-chapter],[data-reading-part]")];
    if (!els.length) return;
    const io = new IntersectionObserver((entries) => {
      if (replayRef.current != null || performance.now()<manualUntil.current) return;
      const entry=entries.find(x=>x.isIntersecting);
      if(entry) setSel(entry.target.getAttribute("data-chapter")||entry.target.getAttribute("data-reading-part"));
    }, { rootMargin: "-42% 0px -48% 0px" });
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [wideRead, chapterKey, view, report.data, id]);
  // Reading progress along the top of the page.
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    const on = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { const el = document.documentElement; const max = el.scrollHeight - el.clientHeight; if (bar.current) bar.current.style.transform = `scaleX(${max > 0 ? Math.min(1, el.scrollTop / max) : 0})`; }); };
    on(); window.addEventListener("scroll", on, { passive: true }); window.addEventListener("resize", on);
    const resize=new ResizeObserver(on);resize.observe(document.body);
    return () => { resize.disconnect();cancelAnimationFrame(raf); window.removeEventListener("scroll", on); window.removeEventListener("resize", on); };
  }, [id, view]);
  const alerts = useAlerts();
  const followed = (cid: string) => !!alerts.rules[`c:${cid}`]?.enabled;
  const follow = (cid: string, on: boolean) => void alerts.setRule(`c:${cid}`, on ? { enabled: true, onGap: true, onKev: true, minRelevance: null } : null)
    .then(() => toast.success(on ? tr("You will be notified when new news names {name}", { name: name(cid) }) : tr("Stopped following {name}", { name: name(cid) })))
    .catch((err: Error) => toast.error(err.message));
  const { t: tr, lang } = useI18n();
  const loc = LOCALE[lang];
  const low = (x: string | undefined) => (x ? tr(x).toLocaleLowerCase(loc) : "");
  useEffect(() => { setActiveEv(null); }, [id]);
  const jumpTo = (target: string, block: ScrollLogicalPosition = "start") => {
    const node = document.getElementById(target);
    if (!node) return;
    node.focus({ preventScroll: true });
    node.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block });
  };
  const focusEvidence = (text: string) => {
    const idx = evidenceList.indexOf(text.trim());
    if (idx < 0) { toast.message(tr("This quote was not found word for word in the stored text.")); return; }
    if (!document.getElementById("nev-"+idx)) { toast.message(tr("This quote was not found word for word in the stored text.")); return; }
    setActiveEv(idx);
    jumpTo("nev-"+idx,"center");
  };
  const focusSystem=(cid:string,fromShip=false)=>{
    manualUntil.current=performance.now()+1400;
    stopPath();setSel(cid);setExpanded(true);
    const direct=v?.direct_components.find(d=>d.component_id===cid&&d.evidence_verified);
    const idx=direct?evidenceList.indexOf(direct.evidence_text.trim()):-1;
    setActiveEv(idx>=0?idx:null);
    if(fromShip && (direct || rel.mentioned.includes(cid) || e?.propagation.some(p=>p.component_id===cid))){
      if(screen)exitScreen();
      requestAnimationFrame(()=>{
        if(idx>=0 && document.getElementById("nev-"+idx))jumpTo("nev-"+idx,"center");
        else if(document.getElementById("comp-"+cid))jumpTo("comp-"+cid,"center");
        else if(e?.propagation.some(p=>p.component_id===cid))jumpTo("news-dependencies");
      });
    }else if(!wideRead&&!screen&&!fromShip)requestAnimationFrame(()=>jumpTo("news-ship"));
  };
  const pick=(cid:string)=>focusSystem(cid);
  const pendingSection=useRef("");
  const goSection=(section:string)=>{
    const target=section==="ship" ? (intel?"news-ship":"story-meaning") : section==="sources" ? "story-sources" : section;
    if(view==="analysis"){
      pendingSection.current=target;
      void navigate({to:"/news/$id",params:{id},search:{},replace:true,resetScroll:false});return;
    }
    if(target==="simulation"){openScenario();return;}
    if(target==="news-ship"){
      setExpanded(true);
      requestAnimationFrame(()=>jumpTo(wideRead?"news-onboard":"news-ship"));return;
    }
    jumpTo(target);
  };
  useEffect(()=>{
    if(view==="analysis"||!pendingSection.current)return;
    const section=pendingSection.current;pendingSection.current="";
    const job=requestAnimationFrame(()=>goSection(section));
    return ()=>cancelAnimationFrame(job);
  },[view]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loading) return <div className="mx-auto max-w-[1500px] space-y-4"><Skeleton className="h-8 w-2/3" /><div className="grid gap-6 lg:grid-cols-2"><Skeleton className="h-[520px]" /><Skeleton className="h-[520px]" /></div></div>;
  if (!card) return <EmptyState title={tr("This news item is not available")}>{tr("This article may be outside your current view or no longer listed.")} <Link to="/feed" className="text-primary">{tr("Back to news")}</Link></EmptyState>;
  const it = card.item;

  const edges = edgesQ.data ?? [];
  const summary = depth === "title" ? "" : selected.data?.summary || it.ai_summary || it.summary;
  const techFor = (cid: string) => (v?.ttps ?? []).filter((t) => t.id_valid !== false && (t.component_ids?.length ? t.component_ids.includes(cid) : true));
  const baselineOf = (t: ValidatedTtp, cid?: string) => findings.find((f) => f.ttp.id === t.id && f.ttp.framework === t.framework && (!cid || f.component_id === cid));
  const rv = (type: string, key: string) => reviews.data?.find((x) => x.mapping_type === type && x.mapping_key === key);
  const reviewProps = (type: string, key: string) => ({ extraction: e!, type, mkey: key, existing: rv(type, key), comps: components, onSaved: () => qc.invalidateQueries({ queryKey: ["reviews"] }) });
  const published = it.published_at ? new Date(it.published_at).toLocaleDateString(loc, { day: "numeric", month: "long", year: "numeric" }) : tr("Publication date unknown");
  const ship = !!intel;
  const titleLen = headline(it.title).text.length;
  const titleSize = titleLen <= 70 ? "text-[28px] md:text-[36px]" : titleLen <= 120 ? "text-[25px] md:text-[30px]" : "text-[22px] md:text-[26px]";
  const sourceCopy = report.data?.content ?? "";
  const significance = (sourceCopy || it.summary || "").match(/\bwhy (?:it matters|it['’]s important)\s*:\s*([^\n]{12,320}?(?:[.!?](?=\s|$)|$))/im)?.[1]?.trim()
    || v?.direct_components.find(d=>d.evidence_verified && rel.evidence.includes(d.component_id) && d.rationale?.trim())?.rationale;
  const hasLead = !!summary && (!reportId || summary.trim() !== sourceCopy.trim());
  const linked = e?.propagation ?? [];
  const claim=isUnverifiedClaim(card)||!!headline(it.title).claim;
  const visibleIds=showAll ? shipNodes.map(n=>n.id) : [...new Set([...(shipIntel?.litDirect??[]),...(shipIntel?.showInferred?shipIntel.inferred.keys():[])])];
  // Number badges and the picker always use the same order, including across groups.
  const ordered=shipNodes.filter(n=>visibleIds.includes(n.id));
  const grouped=ordered.length>12 && !(screen&&wideRead) && replay==null;
  const groupSize=9;
  const groupCount=Math.ceil(ordered.length/groupSize);
  const activeIndex=ordered.findIndex(n=>n.id===sel);
  const page=grouped ? activeIndex>=0 ? Math.floor(activeIndex/groupSize) : Math.min(pinPage,groupCount-1) : 0;
  const start=page*groupSize;
  const turn=(step:number)=>{
    setSel(null);setActiveEv(null);setPinPage((page+step+groupCount)%groupCount);
  };
  const mode=(all:boolean,dependencies:boolean)=>{
    stopPath();setSel(null);setPinPage(0);setActiveEv(null);setShowAll(all);setContext(dependencies);setResetKey(k=>k+1);
  };

  return (
    <div className="story-page mx-auto max-w-[1500px]">
      <div className="story-nav">
        <nav aria-label={tr("News item view")}>
          <Link to="/feed" title={tr("All news")} aria-label={tr("All news")}><ArrowLeft size={17}/></Link>
          <Link to="/news/$id" params={{id}} search={{}} replace aria-current={!view?"page":undefined} onClick={()=>{if(!view)window.scrollTo({top:0});}}>{tr("Overview")}</Link>
          <button type="button" onClick={()=>goSection("ship")}>{tr("Ship impact")}</button>
          {scenarios.length>0&&<button type="button" onClick={()=>goSection("simulation")}>{tr("Simulation")}</button>}
          <Link to="/news/$id" params={{ id }} search={{ view: "analysis" }} replace data-on={view === "analysis"} aria-current={view === "analysis" ? "page" : undefined} >{tr("Full analysis")}{findings.filter((f) => f.novelty === "NEW_TO_MODEL" || f.novelty === "NEW_FOR_COMPONENT").length > 0 && <span className="seg-count">{findings.filter((f) => f.novelty === "NEW_TO_MODEL" || f.novelty === "NEW_FOR_COMPONENT").length}</span>}</Link>
          <button type="button" onClick={()=>goSection("sources")}>{tr("Sources")}</button>
        </nav>
        <div className="h-[3px] bg-border/50" aria-hidden><div ref={bar} className="h-full origin-left bg-primary" style={{transform:"scaleX(0)"}}/></div>
      </div>
      {view === "analysis" ? <div className="page-enter space-y-3">
        <header className="news-intro space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
            <Publisher card={card}/><span aria-hidden>·</span><span>{published}</span>
            <Badge tone={KIND_TONE[kind]} title={tr(NEWS_KIND_HINT[kind])}>{tr(NEWS_KIND_LABEL[kind])}</Badge>
          </div>
          <h2 className="max-w-5xl text-[clamp(1.5rem,2.25vw,2.2rem)] font-semibold"><Headline title={versionedTitle(it.title,it.url)} /></h2>
          {it.title_original && <p className="max-w-5xl text-[13px] text-muted-foreground">{tr("Original title (translated for display)")} · {plainText(it.title_original)}</p>}
          <ArticleActions card={card} text={sourceCopy||summary}/>
          <SameStory id={it.id} cards={cards} />
          {reportId && <Link className="inline-flex text-sm text-primary" to="/architecture" search={{item:reportId}}>{tr("View on ship")}</Link>}
        </header>
        {reportId ? <ReportAnalysis reportId={reportId} existing={isMemberView() ? selected.data?.extraction : e} onDeleted={() => navigate({ to: "/feed" })} />
          : <div className="card-surface"><EmptyState title={tr("Not analysed yet")}>{tr("Analyse it to see which parts of the ship it relates to.")}</EmptyState></div>}
      </div> :
      <div className={cn("news-layout grid gap-x-8 gap-y-6", ship ? "lg:grid-cols-[minmax(0,55fr)_minmax(0,45fr)]" : "mx-auto max-w-[780px]")}>
        {/* 1. Header and the one-sentence takeaway */}
        <header className="news-intro min-w-0 space-y-4 lg:col-start-1">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-[13px] text-muted-foreground">
              <Publisher card={card}/><span aria-hidden>·</span><span>{published}</span>
              {kind !== "pending" && kind !== "general" && <Badge tone={KIND_TONE[kind]} title={tr(NEWS_KIND_HINT[kind])}>{tr(NEWS_KIND_LABEL[kind])}</Badge>}
              {it.triage_criterion === "shore" && <span title={tr("An incident at a maritime organisation on shore (company or port IT), not an attack on a ship's systems")}>· {tr("Shore & company")}</span>}
              {it.triage_criterion === "technology" && <span title={tr("Not maritime-specific: relevant because the technology also exists on ships.")}>· {tr("Shared technology")}</span>}
            </div>
            <h2 className={cn("font-semibold leading-[1.15] tracking-[-0.025em] text-balance", titleSize)} style={{ fontStretch: "94%" }}><Headline title={versionedTitle(it.title,it.url)} /></h2>
            {it.title_original && <p className="text-[13px] text-muted-foreground">{tr("Original title (translated for display)")} · {plainText(it.title_original)}</p>}
          </div>
          <ArticleActions card={card} text={[summary,sourceCopy!==summary?sourceCopy:""].join(" ")}/>
          {imageFit==="hero" ? <NewsHeroImage src={it.image_url} fit={imageFit}/> : null}
          <div className="story-key">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3>{tr("Key takeaways")}</h3>
              {claim?<Badge tone="neutral">{tr("Unverified claim")}</Badge>:impact&&<UrgencyPill level={impact.urgency.level} reasons={impact.urgency.reasons} className="text-xs"/>}
            </div>
            <div className="story-what">
              {imageFit==="thumb" && <NewsThumbImage src={it.image_url} fit={imageFit} className="story-photo"/>}
              <h4>{tr("What happened?")}</h4>
              <p>{summary ? <LinkedSummary text={summary} systems={systems} focus={pick}/> : tr(DEPTH_HINT[depth])}</p>
              {summary&&<small>{it.ai_summary||selected.data?.summary?tr("Summary"):tr("Publisher’s summary")}</small>}
            </div>
            <div>
              <h4>{tr("Why it matters")}</h4>
              <p>{claim ? tr("This is a third-party claim. Verify it with the organisation before taking action.") :
                significance || impact?.urgency.reasons.map(reason=>tr(reason)).join(" · ") || tr(NEWS_KIND_HINT[kind])}</p>
            </div>
            <div id="story-meaning" tabIndex={-1}>
              <h4>{tr("How could this affect my ship?")}</h4>
              {!claim && rel.evidence.length>0 ? <>
                {impact?.scenario&&impact.outcome&&<><small>{tr("Possible scenario, not a reported outcome")}</small><p>{tr(impact.outcome)}</p></>}
                <div className="story-systems">{rel.evidence.map(cid=><button type="button" key={cid} aria-pressed={sel===cid} onClick={()=>pick(cid)}><ShipIcon size={15}/>{name(cid)}</button>)}</div>
              </> : <p>{tr("No shipboard impact established")}</p>}
            </div>
          </div>
          {!reportId && depth!=="full" && <p className="news-note">{tr(DEPTH_HINT[depth])}</p>}
          <div className="news-tools">
            {reportId && <button type="button" onClick={()=>jumpTo("story-sources")}>{tr("Source text")}</button>}
            {ship && <button type="button" onClick={()=>jumpTo("news-onboard")}>{tr("On the ship")}</button>}
            {v && linked.length>0 && <button type="button" onClick={()=>jumpTo("news-dependencies")}>{tr("Connected systems")}</button>}
            {!!impact?.checks.length&&<button type="button" onClick={()=>jumpTo("story-checks")}>{tr("Recommended checks")}</button>}
          </div>
          <SameStory id={it.id} cards={cards} />
        </header>

        {/* 2. The ship: beside the reading column on wide screens (it follows the part being read), under the takeaway on phones. */}
        {ship && <aside id="news-ship" ref={frame} data-expanded={screen} tabIndex={-1}
          className="story-ship min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-start">
          <div className="story-frame">
            <div className="story-head">
              <button type="button" disabled={wideRead||screen} aria-expanded={wideRead||expanded||screen} onClick={()=>setExpanded(!expanded)}>
                <ShipIcon size={17}/>{tr("Ship impact")}{!wideRead&&!screen&&<ChevronDown className={expanded?"rotate-180":""} size={16}/>}
              </button>
              <button type="button" title={tr("Reset view")} aria-label={tr("Reset view")} onClick={()=>mode(showAll,context)}><RotateCcw size={16}/></button>
              <button type="button" aria-label={screen?tr("Exit full screen"):tr("Full screen")} title={screen?tr("Exit full screen"):tr("Full screen")} onClick={fullScreen}>
                {screen?<Minimize2 size={17}/>:<Maximize2 size={17}/>}
              </button>
            </div>
            {(wideRead||expanded||screen)&&<>
              <div className="story-modes">
                <button type="button" aria-pressed={!context&&!showAll&&replay==null} onClick={()=>mode(false,false)}>{tr("Affected systems")}</button>
                {!!linked.length&&<button type="button" aria-pressed={context&&!showAll&&replay==null} onClick={()=>mode(false,true)}>{tr("Dependencies")}</button>}
                <button type="button" aria-pressed={showAll} onClick={()=>mode(true,true)}>{tr("All systems")}</button>
                {!!scenarios.length&&<button type="button" onClick={openScenario}><Play size={13}/>{tr("Simulation")}</button>}
              </div>
              <div className="story-canvas">
            {webgl ? <SceneBoundary fallback={<div className="grid h-full place-items-center p-6 text-center text-sm text-muted-foreground">{tr("3D view needs WebGL. The component list on the left shows the same mapping.")}</div>}><Suspense fallback={<Skeleton className="absolute inset-0 rounded-none" />}>
                <ShipScene reader={showAll?"all":"related"} readerWindow={grouped ? {start,count:groupSize} : undefined} nodes={shipNodes} edges={edges} colorOf={() => "#3a4a5c"} labels={false} intel={shipIntel}
                  selected={shipIntel?.focus??null} onSelect={cid=>focusSystem(cid,true)} interactive dark={dark} resetKey={resetKey} compact={phone} />
            </Suspense></SceneBoundary> : <div className="grid h-full place-items-center p-6 text-center text-sm text-muted-foreground">{tr("3D view needs WebGL. The component list on the left shows the same mapping.")}</div>}
              </div>
              <div className="story-legend">
                {!!rel.evidence.length&&<span><i style={{background:"#ff9863"}}/>{tr("Security evidence")}</span>}
                {!!rel.mentioned.length&&<span><i style={{background:"#8bd9ff"}}/>{tr("Mentioned only")}</span>}
                {shipIntel?.showInferred&&!!linked.length&&<span><i style={{background:"#ffd265"}}/>{tr("Modelled dependency")}</span>}
              </div>
            {replay != null && attackPath ? <div className="flex items-center gap-3 rounded-lg bg-background/90 px-3 py-2 text-[12px] shadow-sm backdrop-blur-sm">
              <span className="grid h-6 min-w-6 shrink-0 place-items-center rounded-full bg-primary/15 px-1.5 text-[11px] font-semibold tabular-nums text-primary">{replay + 1}/{replaySteps}</span>
              <span className="min-w-0 flex-1 truncate">{attackPath.stages[replay] ? <><span className="font-medium">{tr(attackPath.stages[replay]!.label)}</span><span className="text-muted-foreground"> · {attackPath.stages[replay]!.parts.map(name).join(", ") || tr("no specific part")}</span></> : <><span className="font-medium">{tr("Could reach next")}</span><span className="text-muted-foreground"> · {tr("dependency context, not reported")}</span></>}</span>
              <button type="button" onClick={stopPath} className="shrink-0 rounded px-2 py-1 text-muted-foreground ease-ui hover:bg-muted hover:text-foreground">{playing ? tr("Stop") : tr("Close")}</button>
              </div> : <div className="story-picker">
                <select aria-label={tr("Select a system")} value={sel??""} onChange={event=>event.target.value?focusSystem(event.target.value):mode(showAll,context)}>
                  <option value="">{tr("Select a system")} ({visibleIds.length})</option>
                  {ordered.map((n,i)=><option key={n.id} value={n.id}>{i+1} · {n.name}</option>)}
                </select>
                {grouped&&<div className="story-groups">
                  <button type="button" aria-label={tr("Previous systems")} onClick={()=>turn(-1)}>‹</button>
                  <span aria-live="polite">{start+1}–{Math.min(start+groupSize,ordered.length)} / {ordered.length}</span>
                  <button type="button" aria-label={tr("Next systems")} onClick={()=>turn(1)}>›</button>
                </div>}
                {sel&&<span>{rel.evidence.includes(sel)?tr("Security evidence"):rel.mentioned.includes(sel)?tr("Mentioned only"):
                  context&&intel?.inferred.has(sel)?tr("Modelled dependency"):tr("Reference ship")}</span>}
              </div>}
              {sel && shipIntel?.cards.get(sel) && <div className="story-selection">
                <strong>{name(sel)}</strong>
                <span>{[...shipIntel.cards.get(sel)!.techniques,...shipIntel.cards.get(sel)!.cves].join(" · ")}</span>
                <button type="button" onClick={()=>focusSystem(sel,true)}>{tr("Show in article")} →</button>
              </div>}
            </>}
          </div>
        </aside>}

        {/* 3. The story, in reading order */}
        <article className="news-reading min-w-0 lg:col-start-1">
          <div id="story-sources" tabIndex={-1}>
            {reportId ? (report.isLoading ? <Skeleton className="h-40"/> :
              <ArticleSource depth={depth} publisher={shortSource(card.source?.name)} content={sourceCopy} url={it.url}
                evidences={evidenceList} active={activeEv} chapters={chapters} onQuote={idx=>{
                  const cid=chapters.get(idx);if(cid)focusSystem(cid);setActiveEv(idx);
                }}/>) : <a className="text-primary" href={it.url} target="_blank" rel="noopener noreferrer">{tr("Read the original")} ↗</a>}
          </div>
          {!e ? (
            <section className="card-surface flex flex-wrap items-center gap-4 p-5">
              {analysing ? <><Loader2 className="h-5 w-5 animate-spin text-primary" /><div><p className="text-sm font-medium">{tr("Analysing this item")}</p><p className="text-xs text-muted-foreground">{tr("Mapping it to the ship architecture and checking techniques against MITRE. This usually takes under a minute.")}</p></div></>
                : <><div className="min-w-0 flex-1"><p className="text-sm font-medium">{it.status === "not_relevant" ? tr("Filtered as not relevant to ships") : it.status === "failed" ? tr("The last analysis attempt failed") : tr("Not analysed yet")}</p><p className="text-xs text-muted-foreground">{it.status === "failed" && it.error ? it.error : it.relevance_reason ?? tr("Analyse it to see which parts of the ship it relates to.")}</p>{held && <p className="mt-1.5 text-xs text-foreground/80">{/cap|limit/i.test(held) ? tr("Today's AI analysis limit is used up, so this item will be analysed after the daily reset (03:00 Tallinn time).") : held}</p>}</div>{isOwner ? <Button size="sm" onClick={() => analyse()}><Sparkles />{tr("Analyse now")}</Button> : it.status === "relevant" && !held && <span className="shrink-0 text-xs text-muted-foreground">{tr("Queued for the next shared update")}</span>}</>}
            </section>
          ) : v && (
            <>
              {/* One chapter per ship part; on wide screens the ship turns to the chapter in the middle of the screen. */}
              {ship && <section id="news-onboard" tabIndex={-1} className="space-y-4">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1"><h3 className="text-[17px] font-semibold tracking-[-0.01em]">{tr("On the ship")}</h3><span className="text-xs text-muted-foreground">{tr("{a} with security evidence · {b} mentioned", { a: rel.evidence.length, b: rel.mentioned.length })}</span></div>
                <p className="max-w-[66ch] text-[12.5px] leading-relaxed text-muted-foreground">{tr("Maribly maps the report to a reference ship. A match does not establish that your vessel was affected.")}</p>
                <ol className="space-y-4">
                  {[...rel.evidence, ...rel.mentioned].map((cid, n) => {
                    const d = v.direct_components.find((x) => x.component_id === cid)!;
                    const sec = rel.evidence.includes(cid);
                    const ts = techFor(cid);
                    const on = sel === cid;
                    return (
                      <li tabIndex={-1} key={cid} id={`comp-${cid}`} data-chapter={cid} className={cn("news-part relative scroll-mt-28", on && "is-current")} style={{ ["--tone" as string]: sec ? "#f08a4b" : "#7cc4e8" }}>
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11.5px] font-semibold tabular-nums" style={{ background: "color-mix(in oklch, var(--tone) 18%, transparent)", color: "var(--tone)" }}>{n + 1}</span>
                          <button type="button" onClick={() => pick(cid)} className="text-left text-[16px] font-semibold tracking-[-0.01em] hover:text-primary">{name(cid)}</button>
                          <Mono className="text-xs text-muted-foreground">{cid}</Mono>
                          {on && <span className="ml-auto inline-flex items-center gap-1.5 text-[11.5px] font-medium" style={{ color: "var(--tone)" }}><span className="h-1.5 w-1.5 rounded-full" style={{ background: "var(--tone)" }} />{tr("On the ship now")}</span>}
                        </div>
                        <p className="mt-1 pl-[34px] text-[12px] text-muted-foreground">{sec ? tr("Security evidence") : tr("Mentioned, no threat evidence")} · {tr("confidence")} {d.confidence.toFixed(2)}</p>
                        {d.rationale && <p className="mt-3 max-w-[64ch] text-[15px] leading-relaxed text-foreground/90">{d.rationale}</p>}
                        <PullQuote text={d.evidence_text} verified={!!d.evidence_verified} onClick={() => focusEvidence(d.evidence_text)} />
                        {(ts.length > 0 || sec) && <div className="mt-3 flex flex-wrap items-center gap-1.5">
                          {ts.map((t) => { const f = baselineOf(t, cid); return <span key={`${t.framework}|${t.id}`} className="inline-flex flex-wrap items-center gap-1.5 text-[12.5px]"><Mono className="text-[11px]">{t.id}</Mono>{t.official_name ?? t.name}{f && <span className="text-muted-foreground">· {low(BADGE_OF[f.novelty])}</span>}</span>; })}
                          <button type="button" onClick={() => follow(cid, !followed(cid))} className={cn("ml-auto inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11.5px] hover:border-primary/40 hover:text-primary", followed(cid) && "border-primary/40 text-primary")} title={tr("Get a notification when new news names this ship system")}>{followed(cid) ? <BellRing className="h-3 w-3" /> : <BellPlus className="h-3 w-3" />}{followed(cid) ? tr("Following") : tr("Follow")}</button>
                        </div>}
                        {correct && <ReviewControl {...reviewProps("direct_component", cid)} allowCorrect />}
                      </li>
                    );
                  })}
                </ol>
              </section>}

              {linked.length>0 && <LinkedSystems paths={linked} name={name} showing={!!shipIntel?.showInferred} onToggle={ship && webgl ? ()=>{
                mode(false,!shipIntel?.showInferred);
                if(!shipIntel?.showInferred && !wideRead){setExpanded(true);requestAnimationFrame(()=>jumpTo("news-ship"));}
              }:undefined}/>}
              {/* What it could mean, then the replay on demand */}
              {impact && (impact.whatIf || impact.checks.length > 0) && <section className="space-y-4 news-impact">
                <div className="flex flex-wrap items-center gap-2"><h3 className="mr-auto text-[17px] font-semibold tracking-[-0.01em]">{tr("What it could mean for an autonomous ship")}</h3><span className="text-xs text-muted-foreground">{tr("Hypothetical, not in the article")}</span></div>
                {impact.whatIf && <p className="max-w-[64ch] text-[15px] leading-relaxed text-foreground/90"><GlossaryText text={tr(impact.whatIf)} /></p>}
                {impact.checks.length > 0 && <div id="story-checks" tabIndex={-1}><h4 className="text-[13px] font-semibold text-foreground/80">{tr("Recommended checks")}</h4>
                  <ul className="mt-2 space-y-2">{impact.checks.map((c) => <li key={c} className="flex gap-2.5 text-[14px] leading-relaxed"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" /><GlossaryText text={tr(c)} /></li>)}</ul></div>}
                {scenarios.length > 0 && !scnOpen && <button type="button" onClick={openScenario} className="group relative flex w-full items-center gap-4 overflow-hidden rounded-xl border border-primary/25 bg-[color-mix(in_oklch,var(--color-primary)_8%,var(--color-card))] p-4 text-left ease-ui hover:border-primary/50">
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground shadow-md ease-ui group-hover:scale-105"><Play className="ml-0.5 h-5 w-5" /></span>
                  <span className="min-w-0"><span className="block text-[14.5px] font-semibold">{tr("Watch it play out")}: {tr(SCENARIOS[scenarios[0]!.kind].label)}</span><span className="block text-[12px] text-muted-foreground">{tr("A short replay on an autonomous ship · a training example, not a prediction")}</span></span>
                  <ArrowRight className="ml-auto h-4 w-4 shrink-0 text-muted-foreground ease-ui group-hover:translate-x-0.5 group-hover:text-primary" />
                </button>}
              </section>}
              {scnOpen && <div id="news-scenario" className="scroll-mt-36"><ScenarioPanel key={id} itemId={id} picks={scenarios} name={name} dark={dark} webgl={webgl} playSignal={playSignal} defaultOpen extra={(k) => <Link to="/scenarios" search={{ s: k }} className="inline-flex items-center gap-1 text-xs text-primary hover:underline">{tr("Open in the scenario library")}<ArrowRight className="h-3 w-3" /></Link>} /></div>}
              {/* The takeaway already says no part is named; on-shore incidents add how shore usually reaches a ship. */}
              {!ship && it.triage_criterion === "shore" && <p className="rounded-xl border border-dashed px-4 py-3 text-[13px] text-muted-foreground">{tr("This happened on shore, in a maritime organisation's company or port IT. The text names no ship system, so nothing is claimed about a ship; shared networks, crew e-mail and remote access are the usual paths from shore to ship.")}</p>}

              {attackPath && <AttackPathPanel path={attackPath} name={name} onQuote={focusEvidence} onSelect={pick} active={replay} playing={playing} onPlay={intel && webgl ? playPath : undefined} onStop={stopPath} />}

              {v.ttps.length > 0 && <section className="space-y-3">
                <h3 className="text-[17px] font-semibold tracking-[-0.01em]">{tr("Techniques")} <span className="font-normal text-muted-foreground">({v.ttps.length})</span></h3>
                <ul className="news-facts divide-y">
                  {v.ttps.map((t) => { const f = baselineOf(t); return (
                    <li key={`${t.framework}|${t.id}`} className="space-y-2 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link to="/technique/$id" params={{ id: t.id }} search={{ framework: t.framework }} className="font-mono text-[13px] font-semibold hover:text-primary">{t.id}</Link>
                        <span className="font-medium">{t.official_name ?? t.name}</span>
                        <span className="text-xs text-muted-foreground">{t.framework}</span>
                        <Badge tone={t.mapping_type === "explicit" ? "info" : "inferred"} title={t.mapping_type === "explicit" ? tr("The article names or clearly describes this technique.") : tr("Inferred by the AI from the described behaviour.")}>{t.mapping_type === "explicit" ? tr("Stated in the article") : tr("Inferred by AI")}</Badge>
                        {t.evidence_type && <Badge tone="neutral">{EVIDENCE_TYPE[t.evidence_type] ? tr(EVIDENCE_TYPE[t.evidence_type]!) : t.evidence_type}</Badge>}
                        {t.status && t.status !== "VALID" && <Badge tone="mismatch" title={tr("Checked against the synced MITRE knowledge base.")}>{t.status === "NAME_MISMATCH" ? tr("name differs from MITRE") : t.status.toLowerCase().replace("_", " ")}</Badge>}
                      </div>
                      {f && <p className="text-xs text-muted-foreground">{tr("Compared with the reference threat model: {verdict} for {part}.", { verdict: low(BADGE_OF[f.novelty]), part: name(f.component_id) })}</p>}
                      {(t.evidence_sentences ?? [t.evidence_text]).slice(0, 2).map((q) => <Quote key={q} text={q} verified={!!t.evidence_verified} onClick={() => focusEvidence(q)} />)}
                      {correct && <ReviewControl {...reviewProps("ttp", `${t.framework}|${t.id}`)} />}
                    </li>
                  ); })}
                </ul>
              </section>}

              {v.cves.length > 0 && <section className="space-y-3">
                <h3 className="text-[17px] font-semibold tracking-[-0.01em]">{tr("Vulnerabilities")}</h3>
                <ul className="news-facts divide-y">{v.cves.map((c) => (
                  <li key={c.id} className="space-y-2 py-3">
                    <div className="flex flex-wrap items-center gap-2"><a href={`https://nvd.nist.gov/vuln/detail/${c.id}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-[13px] font-semibold hover:text-primary">{c.id}<ExternalLink className="h-3 w-3" /></a>{c.status && c.status !== "VALID" && <Badge tone="mismatch">{c.status.toLowerCase().replace("_", " ")}</Badge>}{card.kev.includes(c.id) && <Badge tone="mismatch">{tr("Known exploited (CISA KEV)")}</Badge>}</div>
                    {c.nvd_description && <p className="text-xs text-muted-foreground">{c.nvd_description}</p>}
                    <Quote text={c.evidence_text} verified={!!c.evidence_verified} onClick={() => focusEvidence(c.evidence_text)} />
                  </li>
                ))}</ul>
              </section>}
            </>
          )}

          <SourceTrail card={card} cards={cards} reader/>
          {isOwner && e && <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
            <span>{tr("Analysed with {model}", { model: e.model.replace("anthropic/", "") })} · {new Date(e.updated_at ?? e.created_at).toLocaleString(loc)}</span>
            <button type="button" onClick={() => setCorrect(!correct)} className="text-primary hover:underline">{correct ? tr("Done correcting") : tr("Something wrong? Correct a mapping")}</button>
          </div>}

          {/* Keep reading: other news on the same parts */}
          {related.length > 0 && <section className="space-y-3 border-t pt-7">
            <h3 className="text-[17px] font-semibold tracking-[-0.01em]">{tr("Related news")}</h3>
            <ul className="divide-y">{related.map((c) => (
              <li key={c.item.id}><Link to="/news/$id" params={{ id: c.item.id }} className="group grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 py-3">
                <span className="text-[11.5px] text-muted-foreground">{shortSource(c.source?.name)} · {new Date(c.date).toLocaleDateString(loc, { day: "numeric", month: "short" })}</span>
                <span className="col-start-1 text-[16px] font-medium leading-snug group-hover:text-primary"><Headline title={c.item.title} /></span>
                <ArrowRight className="col-start-2 row-start-1 row-span-2 h-4 w-4 text-muted-foreground ease-ui group-hover:translate-x-0.5 group-hover:text-primary" />
              </Link></li>
            ))}</ul>
          </section>}
          <KeepReading card={card} next={reading.next}/>
        </article>
      </div>}
    </div>
  );
}

/** An evidence sentence from the article, set as a quote; selecting it jumps to that sentence in the source. */
function PullQuote({ text, verified, onClick }: { text: string; verified: boolean; onClick: () => void }) {
  const tr = useT();
  if (!text?.trim()) return null;
  return (
    <figure className="mt-4">
      <button type="button" onClick={onClick} className="group relative block w-full py-1 text-left ease-ui hover:text-primary">
        <span aria-hidden className="absolute left-0 top-0 font-serif text-[34px] leading-none" style={{ color: "color-mix(in oklch, var(--tone, var(--color-primary)) 70%, transparent)" }}>“</span>
        <blockquote className="pl-4 text-[14.5px] italic leading-relaxed text-foreground/85">{text.trim()}</blockquote>
        <figcaption className="mt-2 pl-4 text-[11.5px] text-muted-foreground">{tr("From the article")} · <span className="group-hover:text-primary">{tr("View in context")}</span>{!verified && <span className="ml-2 text-mismatch-foreground">{tr("quote not found word for word in the stored text")}</span>}</figcaption>
      </button>
    </figure>
  );
}

function Quote({ text, verified, onClick }: { text: string; verified: boolean; onClick: () => void }) {
  const tr = useT();
  if (!text?.trim()) return null;
  return (
    <button type="button" onClick={onClick} className="mt-2 block w-full border-l-2 border-primary/40 pl-3 text-left text-[13px] italic leading-relaxed text-foreground/75 hover:border-primary hover:text-foreground">
      “{text.trim()}”{!verified && <span className="ml-2 not-italic text-[11px] text-mismatch-foreground">{tr("quote not found word for word in the stored text")}</span>}
    </button>
  );
}
