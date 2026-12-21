import { readTitles, saveTitles, clearTitles } from "@/lib/readerStartup";
import { canExport, isMemberView } from "@/lib/accessMode";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { lazyChunk } from "@/lib/lazyChunk";
import { arxivEdition, paperKey, versionedTitle } from "@/lib/paperExamples";
import { Activity, Suspense, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Bell, BellOff, Bookmark, CheckCheck, Download, ExternalLink, EyeOff, FileText, LayoutList, Loader2, Newspaper, Play, RefreshCw, RotateCcw, Save, Sparkles, Star, VolumeX, X, Rows3, PanelLeft, MoreHorizontal, SlidersHorizontal, ChevronDown, CheckCircle2, CircleAlert, Rss, GraduationCap } from "lucide-react";
import { useFeed, recentCards, type FeedCard } from "@/lib/useFeed";
import { SourceTrail } from "@/components/feed/SourceTrail";
import { useWatch, WatchButton } from "@/components/Watch";
import { Clock, Eye, Ship } from "lucide-react";
import { CoverStory, NewsTopics, PersonaliseNews, type ReaderTopic } from "@/components/feed/NewsDesk";
import { areaNames, inMyAreas, reportedAttack } from "@/lib/newsDesk";
import { SEA_AREAS } from "@/lib/gnssMap";
import { navigationStory, isSectorTrend } from "@/lib/readerSignals";
import { kindOf } from "@/lib/intel";
import { attackTags } from "@/lib/cardTags";
import { timed, memoBySnapshot } from "@/lib/memo";
import { contentDepth, DEPTH_HINT, DEPTH_LABEL, NEWS_KIND_HINT, NEWS_KIND_LABEL, relatedComponents, type NewsKind } from "@/lib/newsKind";
import { recentReaderRows, fetchFeedChanges, fetchFeedSettings, fetchPause, fetchScheduleHealth, fetchUsageToday, updateItem } from "@/lib/feedData";
import { fetchNow, fetchThumbnails, processNext, retriageRelevant, retryItem, triageBacklog } from "@/lib/feed.functions";
import { createSnapshot } from "@/lib/snapshot";
import { readerStory } from "@/lib/shipThreat";
import { PartTile } from "@/components/feed/PartTile";
import { addMute, addToBoard, createBoard, deleteAiFeed, deleteBoard, deleteMute, fetchKbTechniques, fetchMutes, markAllRead, removeFromBoard, saveAiFeed, searchFeed } from "@/lib/feedStore";
import { isMuted, matchFilters, parseQuery, queryToDefinition, removeToken } from "@/lib/feedQuery";
import { canBrief, componentTree, feedLabel, inFeed, isComponentFeed, isPaperSource, isUnverifiedClaim } from "@/lib/feedViews";
import { useAlerts, useFeedAux } from "@/lib/useAlerts";
import { download } from "@/lib/download";
import { expandQuery, fetchConcepts, matchedVia, setConceptContext } from "@/lib/concepts";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { FeedSidebar } from "@/components/feed/FeedSidebar";
import type { BuilderValue } from "@/components/feed/FeedBuilder";
const FeedBuilder = lazyChunk(() => import("@/components/feed/FeedBuilder").then(m => ({ default: m.FeedBuilder })));
import type { Insight } from "@/components/feed/InsightPanel";
const InsightPanel = lazyChunk(() => import("@/components/feed/InsightPanel").then(m => ({ default: m.InsightPanel })));
const BoardPicker = lazyChunk(() => import("@/components/feed/BoardPicker").then(m => ({ default: m.BoardPicker })));
import { BriefPanel } from "@/components/feed/BriefPanel";
import { AiPausedNotice } from "@/components/feed/AiPausedNotice";
import { Badge, EmptyState, Mono } from "@/components/Flag";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { reportDetailOptions } from "@/components/feed/ReadingPane";
import { Skeleton } from "@/components/Flag";
import type { FeedItem } from "@/lib/feedData";
import { cn } from "@/lib/utils";
import { arrival } from "@/lib/watch";
import { shipImpact, articleUrgency, URGENCY_HINT } from "@/lib/shipImpact";
import { useRole } from "@/lib/useRole";
import { isCurrentTriage, isNewItem } from "@/lib/feed";
import { headline } from "@/lib/headline";
import { collapseStories, storyIndex } from "@/lib/storyCards";
import { useHeadline } from "@/lib/useHeadline";
import { cleanSnippet, publisherLabel, shortSource } from "@/lib/plain";
const ReportsTable = lazyChunk(() => import("@/components/ReportsTable").then(m => ({ default: m.ReportsTable })));

type Search = { id?: string | undefined; f?: string | undefined; q?: string | undefined; scope?: string | undefined; ds?: boolean | undefined; component?: string | undefined; view?: "table" | undefined };

export const Route = createFileRoute("/_authenticated/feed")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    id: typeof s["id"] === "string" ? s["id"] : undefined,
    f: typeof s["f"] === "string" ? s["f"] : undefined,
    q: typeof s["q"] === "string" ? s["q"] : undefined,
    scope: typeof s["scope"] === "string" ? s["scope"] : undefined,
    ds: s["ds"] === true || s["ds"] === "true" ? true : undefined,
    component: typeof s["component"] === "string" ? s["component"] : undefined,
    view: s["view"] === "table" ? "table" : undefined,
  }),
  head: () => ({
    meta: [
      { title: "News — Maribly" },
      { name: "description", content: "Per-component threat intelligence feeds, search, saved searches, boards and alerts for an autonomous ship." },
      { property: "og:title", content: "News — Maribly" },
      { property: "og:description", content: "Per-component threat intelligence feeds, search, saved searches, boards and alerts for an autonomous ship." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: FeedRoute,
});

function FeedRoute() {
  const search = Route.useSearch(); const navigate = useNavigate({ from: "/feed" });
  const tr = useT();
  const table = search.view === "table";
  const scroll = useRef({stream:0,table:0});
  const restore = useRef(false);
  useLayoutEffect(()=>{
    if(!restore.current)return;
    restore.current=false;
    const frame=requestAnimationFrame(()=>window.scrollTo(0,table?scroll.current.table:scroll.current.stream));
    return ()=>cancelAnimationFrame(frame);
  },[table]);
  const switcher = (
    <div role="tablist" aria-label={tr("Feed view")} className="seg-track shrink-0 max-sm:!hidden">
      {([[false, "Stream"], [true, "Table"]] as const).map(([t, l]) => <button key={l} role="tab" aria-selected={table === t} onClick={() => {
        if(t===table)return;
        scroll.current[table?"table":"stream"]=window.scrollY;
        restore.current=true;
        navigate({ search: { ...search, view: t ? "table" : undefined }, resetScroll:false });
      }} className="seg-btn">{tr(l)}</button>)}
    </div>
  );
  return <>
    <Activity mode={table?"hidden":"visible"}><FeedPage switcher={switcher} /></Activity>
    {table && <div className="mx-auto max-w-[1500px] space-y-3"><div className="flex items-center gap-3"><h2 className="mr-auto text-[20px] font-semibold tracking-[-0.02em]">{tr("All reports")}</h2>{switcher}</div><Suspense fallback={<Skeleton className="h-10 w-full" />}><ReportsTable /></Suspense></div>}
    </>;
}

/** Initial value for the deferred sidebar counts: the first paint shows the list, counts follow a moment later. */
const NO_CARDS: FeedCard[] = [];
const NO_MUTES: Awaited<ReturnType<typeof fetchMutes>> = [];
const RANGES = { "1": "24 h", "7": "7 days", "30": "30 days", all: "All time" } as const;
const sel = "h-8 rounded-md border bg-card px-2 text-xs";
type Layout = "list" | "magazine" | "cards";

import { csvCell } from "@/lib/csvSafe";
import { LOCALE, useI18n, useT } from "@/lib/i18n";

const readerStories = memoBySnapshot((cards: FeedCard[]) => new Set(cards.filter(c=>readerStory(c)||(c.item.status==="done"&&!!c.ext&&!!paperKey(c.item)))));

function FeedPage({ switcher }: { switcher: React.ReactNode }) {
  // Time from the first render to the first commit of News (User Timing "feed:first-commit").
  const firstRender = useRef(typeof performance !== "undefined" ? performance.now() : 0);
  useLayoutEffect(() => { try { performance.measure("feed:first-commit", { start: firstRender.current, end: performance.now() }); } catch { /* old browsers */ } }, []);
  const search = Route.useSearch();
  const feedKey = search.f ?? (search.component ? `c:${search.component}` : search.q ? "search" : "all");
  const q = search.q ?? "";
  const downstream = !!search.ds;
  const navigate = useNavigate({ from: "/feed" });
  const qc = useQueryClient();
  const [view, setView] = useState<"relevant" | "not_relevant" | "pipeline" | "all">("relevant");
  const { cards, sources, components, loading: fetching, readerLoading, loadedAt, error: feedError, refetch: retryFeed } = useFeed({ rejected: view === "not_relevant" || view === "all" });
  const { aiFeeds, boards, boardItems } = useFeedAux(fetching && feedKey === "all" && !q);
  const { rules, setRule } = useAlerts();
  const mutes = useQuery({ queryKey: ["mutes"], queryFn: fetchMutes });
  const { isOwner } = useRole();
  const settings = useQuery({ enabled: isOwner, queryKey: ["feed_settings"], queryFn: fetchFeedSettings });
  const usage = useQuery({ enabled: isOwner, queryKey: ["feed_usage"], queryFn: fetchUsageToday });
  const paused = useQuery({ enabled: isOwner, queryKey: ["feed_pause"], queryFn: fetchPause });
  const [builderOpen, setBuilderOpen] = useState(false);
  const kb = useQuery({ queryKey: ["kb_techniques_full"], queryFn: fetchKbTechniques, staleTime: 3600e3, enabled: q.length > 1 || builderOpen });
  const [range, setRange] = useState<keyof typeof RANGES>("all");
  const [unread, setUnread] = useState(false);
  const loading = fetching || (view === "relevant" && readerLoading && !feedError);
  const [techF, setTechF] = useState<"any" | "maritime" | "technology" | "shore">("any");
  const [liveF, setLiveF] = useState<"any" | "live" | "backfill">("any");
  const [sort, setSort] = useState<"newest" | "priority" | "recommended">("recommended");
  const [topic, setTopic] = useState<ReaderTopic>("all");
  const {ids:watched,watch,saved:later,previous,configured,waiting:watchLoading,emptyShip}=useWatch();
  useLayoutEffect(()=>{
    if(loading || feedError)return;
    try{performance.measure("feed:ready",{start:firstRender.current,end:performance.now()});}catch{/* optional */}
  },[loading,feedError]);
  const topicStart=useRef<number|null>(null);
  function chooseTopic(id: typeof topic) {
    if (topic !== id) topicStart.current = performance.now();
    setTopic(id);
    setTechF("any");
  }
  useLayoutEffect(()=>{
    if(topicStart.current===null)return;
    const start=topicStart.current;topicStart.current=null;
    const job=requestAnimationFrame(()=>{try{performance.measure("maribly:filter",{start,end:performance.now()});}catch{/* optional */}});
    return ()=>cancelAnimationFrame(job);
  },[topic]);
  const [previewId,setPreviewId] = useState<string|null>(null);

  const [kindF, setKindF] = useState<NewsKind | "any">("any");
  const [fwF, setFwF] = useState<"any" | "ATT&CK ICS" | "ATT&CK Enterprise" | "ATLAS" | "EMB3D">("any");
  const [layout, setLayout] = useState<Layout>("magazine");
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => { try { setCollapsed(localStorage.getItem("feeds-collapsed") === "true"); } catch {} }, []);
  const toggleTree = () => { setCollapsed(!collapsed); try { localStorage.setItem("feeds-collapsed", String(!collapsed)); } catch {} };
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const { t, lang } = useI18n();
  const [builder, setBuilder] = useState<BuilderValue | null>(null);
  const [insight, setInsight] = useState<Insight>(null);
  const [boardFor, setBoardFor] = useState<string | null>(null);
  const [briefOpen, setBriefOpen] = useState(false);
  const [cursor, setCursor] = useState(0);
  const byKeys = useRef(false);
  const listRef = useRef<HTMLDivElement>(null);
  const sched = useQuery({ enabled: isOwner, queryKey: ["schedule_health"], queryFn: fetchScheduleHealth, refetchInterval: 5 * 60_000 });
  const doFetch = useServerFn(fetchNow), doProcess = useServerFn(processNext), doRetry = useServerFn(retryItem), doTriage = useServerFn(triageBacklog), doThumbs = useServerFn(fetchThumbnails), doRetriage = useServerFn(retriageRelevant);
  const refresh = () => { qc.invalidateQueries({ queryKey: ["feed_items"] }); qc.invalidateQueries({ queryKey: ["extractions"] }); qc.invalidateQueries({ queryKey: ["feed_sources"] }); qc.invalidateQueries({ queryKey: ["feed_usage"] }); qc.invalidateQueries({ queryKey: ["feed_pause"] }); };
  const go = (f: string, extra: Partial<Search> = {}) => { setTopic("all"); setCursor(0); navigate({ search: { f, ...(downstream && isComponentFeed(f) ? { ds: true } : {}), ...extra } }); };

  const ctx = { components, aiFeeds, boards, boardItems, downstream };
  const allMutes = mutes.data ?? NO_MUTES;
  const {user}=Route.useRouteContext();
  const defaultList=view==="relevant"&&topic==="all"&&feedKey==="all"&&!q&&
    !unread&&range==="all"&&techF==="any"&&liveF==="any"&&kindF==="any"&&fwF==="any"&&sort!=="priority";
  const firstPage=loading&&!feedError&&defaultList;
  const owner=canExport()?user.id:"";
  const savedTitles=useMemo(()=>readTitles(owner),[owner]);
  const headlines=firstPage && mutes.data?.length===0 ? savedTitles : [];
  const recent=useQuery({queryKey:["reader-window",user.id],queryFn:recentReaderRows,enabled:firstPage && (!savedTitles.length || !!mutes.data?.length),retry:false,staleTime:60000});
  const firstStories=useMemo(()=>{
    if(!firstPage||!recent.data||!sources.length||!mutes.data)return NO_CARDS;
    const available=recentCards(recent.data.items,sources,recent.data.recent,components)
      .filter(c=>c.source&&readerStory(c)&&!isUnverifiedClaim(c)&&!isMuted(c,mutes.data!,"all"))
      .sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));
    return collapseStories(available,storyIndex(available)).leads.slice(0,4);
  },[firstPage,recent.data,sources,components,mutes.data]);
  const preview=previewId?(cards.find(c=>c.item.id===previewId)??firstStories.find(c=>c.item.id===previewId)):undefined;


  // Maritime and shore news is the default. Shared technology is an explicit filter.

  // New news while the page is open: every three minutes (only while the tab is visible) ask which items arrived or
  // finished processing since the list was loaded. The list itself does not change under the reader; a notice
  // offers the new items, and showing them reloads the list.
  const since = loadedAt ? new Date(loadedAt).toISOString() : null;
  const changes = useQuery({ queryKey: ["feed_changes", since], queryFn: () => fetchFeedChanges(since!), enabled: !!since && !fetching, refetchInterval: 3 * 60_000, refetchIntervalInBackground: false, refetchOnWindowFocus: true, staleTime: 60_000 });
  const freshNews = useMemo(() => {
    if (!changes.data?.length) return 0;
    // The change list carries no analysis, so newly analysed items are counted; the reloaded list keeps those on the ship.
    const listed = new Set(cards.map((c) => c.item.id));
    return changes.data.filter((it) => it.status === "done" && !listed.has(it.id)).length;
  }, [changes.data, cards]);

  // Base set: status view + range + unread.
  // Match the reader scope only when the underlying archive changes.
  const readerSet=readerStories(cards);
  const eligible=useMemo(()=>view==="relevant"&&techF!=="technology"?Array.from(readerSet):cards,[cards,readerSet,view,techF]);
  const base = useMemo(() => eligible.filter((c) => {
    const it = c.item;
    if (it.status === "duplicate") return false;
    if (view === "relevant" && techF === "technology" && (it.status !== "done" || !c.ext)) return false;
    if (techF !== "any" && it.triage_criterion !== techF) return false;
    if(topic==="later"&&!later.includes(it.id))return false;
    if(topic==="mine"&&!watched.has(it.id))return false;
    if(topic==="recent"&&(!previous||!(arrival(c)>previous)))return false;
    if (topic === "ship" && (it.triage_criterion !== "maritime" || !relatedComponents(c.ext?.validated).evidence.length)) return false;
    if (topic === "shore" && it.triage_criterion!=="shore") return false;
    if (topic === "research" && !isPaperSource(c.source)) return false;
    if (topic === "navigation" && !navigationStory(it)) return false;
    if (topic === "areas" && !inMyAreas(c.text, watch.areas)) return false;
    if (topic === "attacks" && !reportedAttack(kindOf(c), isUnverifiedClaim(c) || !!headline(it.title).claim)) return false;
    if (topic === "claims" && !isUnverifiedClaim(c)) return false;
    if (view === "not_relevant" && it.status !== "not_relevant") return false;
    if (view === "pipeline" && !["queued", "triaging", "relevant", "extracting", "failed"].includes(it.status)) return false;
    if (range !== "all" && Date.now() - Date.parse(c.date) > Number(range) * 86400e3) return false;
    return true;
  }), [eligible, view, range, techF, topic,watched,watch.areas,previous,later]);

  const stories = useMemo(() => storyIndex(loading ? NO_CARDS : cards), [loading, cards]);
  const tree = useMemo(() => componentTree(components), [components]);
  // Sidebar counts run over every feed and card; deferring them lets the list paint first.
  const deferredBase = useDeferredValue(base, NO_CARDS);
  const counts = useMemo(() => timed("feed:counts", () => {
    const keys = ["all", "today", "saved", "gaps", "papers", ...components.map((c) => `c:${c.id}`), ...tree.flatMap((l) => [l.key, ...l.children.filter((g) => g.children.length).map((g) => g.key)]), ...aiFeeds.map((f) => `ai:${f.id}`), ...boards.map((b) => `b:${b.id}`)];
    const out: Record<string, number> = {};
    const unreadCards = deferredBase.filter((c) => !c.item.is_read);
    for (const k of keys) {
      // Several outlets may describe one story. Count it once, as in the stream.
      const direct = new Set<FeedCard[] | string>();
      const dependent = new Set<FeedCard[] | string>();
      const component = isComponentFeed(k);
      for (const c of unreadCards) {
        if (isMuted(c, allMutes, k)) continue;
        const story = stories.get(c.item.id) ?? c.item.id;
        if (inFeed(k, c, { ...ctx, downstream: false })) direct.add(story);
        else if (component && inFeed(k, c, { ...ctx, downstream: true })) dependent.add(story);
      }
      out[k] = direct.size;
      // Component feeds also report "potentially affected" (downstream-only) items as context, never as direct intel.
      if (component) {
        direct.forEach(story => dependent.delete(story));
        out[`pot:${k}`] = dependent.size;
      }
    }
    return out;
  }), [deferredBase, components, tree, aiFeeds, boards, boardItems, allMutes, stories]); // eslint-disable-line react-hooks/exhaustive-deps

  const parsed = useMemo(() => parseQuery(q), [q]);
  const scopeAll = search.scope !== "feed";
  const concepts = useQuery({ queryKey: ["concepts"], enabled: !!q || builderOpen || !fetching, queryFn: fetchConcepts, staleTime: 60_000 });
  const conceptCtx = useMemo(() => ({ concepts: concepts.data ?? [], components, kb: kb.data ?? [] }), [concepts.data, components, kb.data]);
  useEffect(() => { if (concepts.data) setConceptContext(conceptCtx); }, [conceptCtx, concepts.data]);
  const expanded = useMemo(() => expandQuery(parsed.terms, parsed.phrases, conceptCtx), [parsed, conceptCtx]);
  const groups = useMemo(() => expanded.map((g) => g.alts.map((a) => a.text)), [expanded]);
  const hits = useQuery({ queryKey: ["search", groups, parsed.excludes], queryFn: () => searchFeed(groups, parsed.excludes), enabled: !!parsed.text.trim() && groups.length > 0 && concepts.isFetched });
  const hitMap = useMemo(() => new Map((hits.data ?? []).map((h) => [h.item_id, h])), [hits.data]);

  // An image URL that several items share is a publisher logo or placeholder, not a photo of the story.
  const sharedImages = useMemo(() => {
    const n = new Map<string, number>();
    for (const c of cards) if (c.item.image_url) n.set(c.item.image_url, (n.get(c.item.image_url) ?? 0) + 1);
    return new Set([...n].filter(([, k]) => k > 1).map(([u]) => u));
  }, [cards]);
  // Reports of the same story are listed as one card that names every outlet (stories.ts).
  const { shown, mutedCount, also } = useMemo(() => timed("feed:shown", () => {
    const done = (list: FeedCard[], mutedCount: number) => { const s = collapseStories(list, stories); return { shown: s.leads, also: s.also, mutedCount }; };
    const scopeKey = q && scopeAll ? "all" : feedKey;
    let list = base.filter((c) => inFeed(scopeKey, c, ctx));
    const before = list.length;
    list = list.filter((c) => !isMuted(c, allMutes, feedKey));
    const mutedCount = before - list.length;
    if (unread) list = list.filter((c) => !c.item.is_read);
    if (liveF !== "any") list = list.filter((c) => c.live === liveF);
    if (kindF !== "any") list = list.filter((c) => kindOf(c) === kindF);
    if (fwF !== "any") list = list.filter((c) => c.ttps.some((t) => t.framework === fwF));
    if (q) {
      if (groups.length) list = list.filter((c) => hitMap.has(c.item.id));
      else if (parsed.excludes.length) list = list.filter((c) => !parsed.excludes.some((x) => c.text.includes(x.toLowerCase())));
      list = list.filter((c) => matchFilters(c, parsed.filters));
      if (groups.length) return done(list.sort((a, b) => (hitMap.get(b.item.id)?.rank ?? 0) - (hitMap.get(a.item.id)?.rank ?? 0)), mutedCount);
    }
    return done(list.sort((a, b) => sort === "priority" ? b.priority - a.priority : ((sort==="recommended" ? Number(isUnverifiedClaim(a))-Number(isUnverifiedClaim(b)) : 0) || Date.parse(b.date)-Date.parse(a.date))), mutedCount);
  }), [stories, base, feedKey, q, scopeAll, parsed, groups, hitMap, unread, liveF, kindF, fwF, sort, allMutes, aiFeeds, boardItems, components, downstream]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(()=>{
    if (!owner || !mutes.data) return;
    if (mutes.data.length) { clearTitles(); return; }
    if (defaultList && !loading && !feedError) saveTitles(owner,shown.filter(c=>!isUnverifiedClaim(c)),loadedAt);
  },[owner,defaultList,loading,feedError,mutes.data,shown,loadedAt]);
  const renderedNews=useRef(false);
  useLayoutEffect(()=>{
    if(renderedNews.current||feedError||(!headlines.length&&!firstStories.length&&(loading||!shown.length)))return;
    renderedNews.current=true;
    try{performance.measure("feed:readable",{start:firstRender.current,end:performance.now()});}catch{/* optional */}
  },[firstStories,headlines.length,loading,feedError,shown.length]);
  const STEP = layout === "list" ? 12 : 5;
  const [limit, setLimit] = useState(STEP);
  // Cover images: look up the publisher's og:image for items on screen that came without one (once per item).
  const thumbAsked = useRef(new Set<string>());
  useEffect(() => {
    if (isMemberView() || layout === "list") return;
    const want = shown.slice(0, limit).filter((c) => !c.item.image_url && !c.item.image_checked_at && !thumbAsked.current.has(c.item.id)).map((c) => c.item.id);
    if (!want.length) return;
    want.forEach((id) => thumbAsked.current.add(id));
    let cancelled = false;
    (async () => {
      for (let i = 0; i < want.length && !cancelled; i += 6) {
        try {
          const r = await doThumbs({ data: { ids: want.slice(i, i + 6) } });
          const now = new Date().toISOString();
          qc.setQueryData<FeedItem[]>(["feed_items"], (items) => items?.map((x) => want.slice(i, i + 6).includes(x.id) ? { ...x, image_url: r.found[x.id] ?? x.image_url ?? null, image_checked_at: x.image_checked_at ?? now } : x));
        } catch { break; }
      }
    })();
    return () => { cancelled = true; };
  }, [shown, layout, limit]); // eslint-disable-line react-hooks/exhaustive-deps

  // Long lists render in steps: the first cards paint at once, more follow as the reader scrolls near the end.
  // Render a screenful first. The observer adds the next batch before it enters view.
  useEffect(() => { setLimit(STEP); setCursor(0); }, [STEP,topic,feedKey, q, view, range, unread, liveF, techF, kindF, fwF, sort, downstream]);
  useEffect(() => { if (cursor >= limit - 3) setLimit((l) => Math.max(l, cursor + STEP)); }, [cursor, limit, STEP]);
  const more = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = more.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) setLimit((l) => l + STEP); }, { rootMargin: "600px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [limit, shown.length, STEP, loading, watchLoading]);
  // Near-duplicate CVEs of the same product from the same source collapse into one card group.
  const [openGroups, setOpenGroups] = useState<Set<string>>(new Set());
  const cveGroups = useMemo(() => {
    const by = new Map<string, string[]>();
    for (const c of shown) { const m = c.item.title.match(/^CVE-\d{4}-\d+\s*\(([^)]+)\)/); if (m) { const k = `${c.item.source_id}|${m[1]}`; by.set(k, [...(by.get(k) ?? []), c.item.id]); } }
    const out = new Map<string, { key: string; product: string; n: number; first: string }>();
    for (const [k, ids] of by) if (ids.length > 1) ids.forEach((id) => out.set(id, { key: k, product: k.split("|")[1]!, n: ids.length, first: ids[0]! }));
    return out;
  }, [shown]);
  // Keep the four cover slots in feed order. Grouped CVEs keep their expand controls.
  const edition = layout==="magazine" && view==="relevant" && feedKey==="all" && !q && topic==="all" &&
    sort==="recommended" && range==="all" && !unread && liveF==="any" && techF==="any" && kindF==="any" &&
    fwF==="any" && shown.length>=4 && shown.slice(0,4).every(c=>!cveGroups.has(c.item.id) && !isUnverifiedClaim(c) && !headline(c.item.title).claim);

  // Entity quick-jumps above the results.
  const entities = useMemo(() => {
    const raw = [...parsed.terms, ...parsed.phrases].join(" ").trim();
    const out: { label: string; sub: string; insight?: Insight; feed?: string; query?: string }[] = [];
    const filt = parsed.filters.find((f) => f.key === "cve" || f.key === "ttp" || f.key === "component");
    const term = filt?.value ?? raw;
    if (!term) return out;
    const lt = term.toLowerCase();
    for (const m of term.match(/CVE-\d{4}-\d{4,}/gi) ?? []) out.push({ label: m.toUpperCase(), sub: "CVE", insight: { type: "cve", id: m.toUpperCase() } });
    const kbm = (kb.data ?? []).filter((t) => t.technique_id.toLowerCase() === lt || (lt.length > 3 && t.name.toLowerCase().includes(lt))).slice(0, 4);
    kbm.forEach((t) => out.push({ label: `${t.technique_id} ${t.name}`, sub: t.framework, insight: { type: "technique", id: t.technique_id } }));
    components.filter((c) => c.id === term || (lt.length > 2 && c.name.toLowerCase().includes(lt)) || (lt.length > 3 && lt.split(/\s+/).some((w) => w.length > 3 && c.name.toLowerCase().includes(w)))).slice(0, 4)
      .forEach((c) => out.push({ label: `${c.id} ${c.name}`, sub: "Component", insight: { type: "component", id: c.id } }));
    const ents = new Map<string, string>();
    cards.forEach((c) => { c.tech.forEach((x) => ents.set(x, "Vendor / product")); c.actors.forEach((x) => ents.set(x, "Threat actor")); c.malware.forEach((x) => ents.set(x, "Malware")); });
    [...ents].filter(([n]) => lt.length > 2 && n.toLowerCase().includes(lt)).slice(0, 4).forEach(([n, t]) => out.push({ label: n, sub: t, query: `"${n}"` }));
    return out.slice(0, 8);
  }, [parsed, kb.data, components, cards]);

  // Keyboard shortcuts.
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, button, a, [contenteditable=true], [role=dialog], [role=menu]") || e.metaKey || e.ctrlKey || e.altKey) return;
      const c = shown[cursor];
      if (e.key === "j") { byKeys.current = true; selectItem(Math.min(shown.length - 1, cursor + 1)); e.preventDefault(); }
      else if (e.key === "k") { byKeys.current = true; selectItem(Math.max(0, cursor - 1)); e.preventDefault(); }
      else if ((e.key === "o" || e.key === "Enter") && c) { navigate({ to: "/news/$id", params: { id: c.item.id } }); }
      else if (isOwner && e.key === "m" && c) patch(c.item.id, { is_read: !c.item.is_read });
      else if (isOwner && e.key === "s" && c) { setBoardFor(c.item.id); e.preventDefault(); }
      else if (e.key === "/") { document.getElementById("global-search")?.focus(); e.preventDefault(); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  });
  // Follow the cursor only when j/k moved it, so the page does not jump when the list appears or a card is clicked.
  useEffect(() => { if (!byKeys.current) return; byKeys.current = false; listRef.current?.querySelector(`[data-idx="${cursor}"]`)?.scrollIntoView({ block: "nearest" }); }, [cursor]);

  const queued = cards.filter((c) => c.item.status === "relevant").length;
  const left = Math.max(0, (settings.data?.daily_cap ?? 40) - (usage.data?.extractions ?? 0));
  const label = q ? `Search: ${q}` : feedLabel(feedKey, ctx);
  const alertRule = rules[feedKey];

  /** One action: check the next sources, triage new items, then analyse a few relevant ones.
   * Each server call stays short; nothing is scheduled to run on its own. */
  async function runFetch() {
    setBusy("fetch");
    const t = toast.loading("Checking sources…");
    try {
      const r = await doFetch();
      if ("skipped" in r) { toast.info(r.skipped, { id: t }); return; }
      const added = r.sources.reduce((n, s) => n + s.inserted, 0);
      const errs = r.sources.filter((s) => s.status === "error").length;
      if (r.triageError) toast.error(r.triageError);
      refresh();
      toast.loading(`${added} new item${added === 1 ? "" : "s"} · checking relevance…`, { id: t });
      const tb = await doTriage().catch(() => null);
      const passed = (r.triage?.passed ?? 0) + (tb && !("skipped" in tb) ? tb.triage?.passed ?? 0 : 0);
      refresh();
      let analysed = 0;
      for (let i = 0; i < 3; i++) {
        toast.loading(`${added} new item${added === 1 ? "" : "s"} · analysing relevant news (${analysed + 1}/3)…`, { id: t });
        const p = await doProcess({ data: {} }); refresh();
        if (p.done) break;
        if (p.ok) analysed++; else toast.error(`Analysis failed: ${p.error}`);
      }
      toast.success(`${added} new item${added === 1 ? "" : "s"} · ${passed} relevant · ${analysed} analysed${errs ? ` · ${errs} source error${errs > 1 ? "s" : ""}` : ""}`, { id: t });
    } catch (e) { toast.error((e as Error).message, { id: t }); } finally { setBusy(null); refresh(); }
  }
  const queueStats=useMemo(()=>{
    const fmt=(values:(string|null|undefined)[])=>{
      const ms=values.reduce<number>((best,v)=>Math.max(best,(v && Date.parse(v))||0),0);
      return ms?new Date(ms).toLocaleString(LOCALE[lang],{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}):"";
    };
    return {collected:fmt(sources.filter(s=>s.last_status==="ok").map(s=>s.last_fetch_at)),
      analysed:fmt(cards.filter(c=>c.item.status==="done"&&!c.manual).map(c=>c.item.integrated_at)),
      old:cards.filter(c=>c.item.status==="relevant"&&Date.parse(c.item.triaged_at??"")<Date.now()-7*86400e3).length};
  },[sources,cards,lang]);
  const waiting = cards.filter((c) => c.item.status === "queued").length;
  const oldRule = cards.filter((c) => ["relevant", "done", "failed"].includes(c.item.status) && c.item.triaged_at && !isCurrentTriage(c.item.triage_model)).length;
  async function recheckOld() {
    setBusy("retriage");
    const t = toast.loading("Re-checking with the stricter rule…");
    let kept = 0, dropped = 0;
    try {
      for (let i = 0; i < 10; i++) {
        const r = await doRetriage(); kept += r.kept; dropped += r.dropped; refresh();
        toast.loading(`Re-checked ${kept + dropped} · ${dropped} no longer relevant`, { id: t });
        if (!r.checked || !r.remaining) break;
      }
      toast.success(`Re-checked ${kept + dropped} items · ${kept} still relevant · ${dropped} set aside`, { id: t });
    } catch (e) { toast.error((e as Error).message, { id: t }); } finally { setBusy(null); refresh(); }
  }
  /** Works through items collected but never checked: cheap keyword filter, then AI triage in batches of 40. */
  async function checkBacklog(rounds = 5) {
    setBusy("backlog");
    const t = toast.loading("Checking waiting items…");
    let relevant = 0, checked = 0, remaining = waiting;
    try {
      for (let i = 0; i < rounds; i++) {
        const r = await doTriage();
        if ("skipped" in r) { toast.info(r.skipped, { id: t }); return; }
        if (r.triageError) { toast.error(r.triageError, { id: t }); return; }
        relevant += r.triage?.passed ?? 0; checked += (r.triage?.considered ?? 0); remaining = r.remaining;
        refresh();
        toast.loading(`Checked ${checked} · ${relevant} relevant · ${remaining} still waiting`, { id: t });
        if (!r.triage?.considered || !remaining) break;
      }
      toast.success(`Checked ${checked} waiting items · ${relevant} relevant${remaining ? ` · ${remaining} still waiting` : ""}`, { id: t });
    } catch (e) { toast.error((e as Error).message, { id: t }); } finally { setBusy(null); refresh(); }
  }
  async function runQueue() {
    setBusy("queue");
    const limit = Math.min(queued, left, 200);
    const t = toast.loading(`Analysing queued news (0/${limit})…`);
    let analysed = 0;
    try {
      for (let i = 0; i < limit; i++) {
        const r = await doProcess({ data: {} }); refresh();
        if (r.done) { toast.info(`${analysed} analysed · ${r.reason}`, { id: t }); return; }
        if (!r.ok) { toast.error(`Stopped after ${analysed} analyses: ${r.error}`, { id: t }); return; }
        analysed++;
        toast.loading(`Analysing queued news (${analysed}/${limit})…`, { id: t });
      }
      toast.success(`${analysed} queued items analysed`, { id: t });
    } catch (e) { toast.error((e as Error).message, { id: t }); } finally { setBusy(null); refresh(); }
  }
  async function analyseOne(id: string) {
    setBusy(id);
    try { const r = await doProcess({ data: { itemId: id } }); if (r.done) toast.info(r.reason); else if (!r.ok) toast.error(r.error); else toast.success("Analysed"); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(null); refresh(); }
  }
  // Old links used ?id= to open a reading pane; they now open the news view.
  useEffect(() => { if (search.id) navigate({ to: "/news/$id", params: { id: search.id }, replace: true }); }, [search.id]); // eslint-disable-line react-hooks/exhaustive-deps
  function selectItem(i: number) { if (shown[i]) setCursor(i); }
  const openItem = (c: FeedCard) => navigate({ to: "/news/$id", params: { id: c.item.id } });
  useEffect(() => { if(isMemberView())return; const next = shown[cursor + 1]; if (next?.item.report_id) qc.prefetchQuery(reportDetailOptions(next.item.report_id)); }, [cursor, shown, qc]);
  async function patch(id: string, p: Parameters<typeof updateItem>[1]) {
    await qc.cancelQueries({ queryKey: ["feed_items"] });
    const before = qc.getQueryData<FeedItem[]>(["feed_items"]);
    const old = before?.find(x => x.id === id); if (!old) return;
    const rollback = Object.fromEntries(Object.keys(p).map(k => [k, old[k as keyof FeedItem]])) as Parameters<typeof updateItem>[1];
    qc.setQueryData<FeedItem[]>(["feed_items"], items => items?.map(x => x.id === id ? { ...x, ...p } : x));
    try {
      await updateItem(id, p);
      toast.success(p.is_read !== undefined ? (p.is_read ? "Marked as read" : "Marked as unread") : p.starred !== undefined ? (p.starred ? "Starred" : "Unstarred") : "Updated", { action: { label: "Undo", onClick: () => { patch(id, rollback); } } });
    } catch (e) { qc.setQueryData(["feed_items"], before); toast.error((e as Error).message); }
  }
  async function snapshot() {
    setBusy("snap");
    try { const v = await createSnapshot(); toast.success(`Evaluation snapshot v${v} saved and downloaded`); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  }
  async function readAll() {
    const ids = shown.filter((c) => !c.item.is_read).map((c) => c.item.id);
    if (!ids.length) return;
    try { await markAllRead(ids); toast.success(`Marked ${ids.length} as read`); } catch (e) { toast.error((e as Error).message); }
    qc.invalidateQueries({ queryKey: ["feed_items"] });
  }
  async function saveFeed(v: BuilderValue) {
    try { const id = await saveAiFeed(v); setBuilder(null); setBuilderOpen(false); await qc.invalidateQueries({ queryKey: ["ai_feeds"] }); go(`ai:${id}`); toast.success("Search saved"); }
    catch (e) { toast.error((e as Error).message); }
  }
  function exportBoard(id: string, fmt: "json" | "csv") {
    const b = boards.find((x) => x.id === id); if (!b) return;
    const rows = boardItems.filter((x) => x.board_id === id).map((x) => {
      const c = cards.find((k) => k.item.id === x.item_id);
      return { item_id: x.item_id, note: x.note, added_at: x.added_at, title: c?.item.title ?? "", url: c?.item.url ?? "", source: c?.source?.name ?? "", published_at: c?.item.published_at ?? null,
        publication_to_integration_hours: c?.lag ?? null, integration_note: c?.manual ? "manual import" : "", live_status: c?.live ?? "", components: c?.direct.map((d) => d.id) ?? [], ttps: c?.ttps.map((t) => t.id) ?? [], cves: c?.cves ?? [], new_to_model: c?.newToModel ?? 0, new_for_component: c?.newForComponent ?? 0 };
    });
    const name = b.name.replace(/[^\w-]+/g, "_");
    if (fmt === "json") download(`board-${name}.json`, JSON.stringify({ board: b.name, exported_at: new Date().toISOString(), items: rows }, null, 2), "application/json");
    else {
      const cols = ["item_id", "title", "url", "source", "published_at", "publication_to_integration_hours", "integration_note", "live_status", "note", "components", "ttps", "cves", "new_to_model", "new_for_component", "added_at"] as const;
      download(`board-${name}.csv`, [cols.join(","), ...rows.map((r) => cols.map((k) => { const v = r[k]; return csvCell(Array.isArray(v) ? v.join(" ") : typeof v === "number" && k === "publication_to_integration_hours" ? v.toFixed(2) : v); }).join(","))].join("\n"), "text/csv");
    }
  }

  const boardNote = (id: string) => feedKey.startsWith("b:") ? boardItems.find((b) => b.board_id === feedKey.slice(2) && b.item_id === id)?.note : undefined;
  const boardTitle = cards.find((c) => c.item.id === boardFor)?.item.title ?? "";

  return (
    <div className="mx-auto flex max-w-[1500px] gap-5 xl:gap-8">
      <FeedSidebar active={feedKey} onSelect={(k) => go(k)} counts={counts} tree={tree} aiFeeds={aiFeeds} boards={boards}
        onNewFeed={() => { setBuilder(null); setBuilderOpen(true); }} onEditFeed={(f) => { setBuilder({ id: f.id, name: f.name, icon: f.icon, definition: f.definition, alert: f.alert ?? {} }); setBuilderOpen(true); }}
        onNewBoard={async () => { const n = window.prompt("Board name"); if (n?.trim()) { await createBoard(n.trim()); qc.invalidateQueries({ queryKey: ["boards"] }); } }}
        onDeleteBoard={async (b) => { if (window.confirm(`Delete board “${b.name}”? Items stay in the feed.`)) { await deleteBoard(b.id); qc.invalidateQueries({ queryKey: ["boards"] }); qc.invalidateQueries({ queryKey: ["board_items"] }); if (feedKey === `b:${b.id}`) go("all"); } }}
        collapsed={collapsed} onToggle={toggleTree} />
      <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
        <SheetContent side="left" className="w-80 overflow-auto"><SheetHeader><SheetTitle>{t("Feeds")}</SheetTitle></SheetHeader>
          <div className="mt-3"><FeedSidebar drawer active={feedKey} onSelect={(k) => { setDrawerOpen(false); go(k); }} counts={counts} tree={tree} aiFeeds={aiFeeds} boards={boards}
        onNewFeed={() => { setBuilder(null); setBuilderOpen(true); }} onEditFeed={(f) => { setBuilder({ id: f.id, name: f.name, icon: f.icon, definition: f.definition, alert: f.alert ?? {} }); setBuilderOpen(true); }}
        onNewBoard={async () => { const n = window.prompt("Board name"); if (n?.trim()) { await createBoard(n.trim()); qc.invalidateQueries({ queryKey: ["boards"] }); } }}
        onDeleteBoard={async (b) => { if (window.confirm(`Delete board “${b.name}”? Items stay in the feed.`)) { await deleteBoard(b.id); qc.invalidateQueries({ queryKey: ["boards"] }); qc.invalidateQueries({ queryKey: ["board_items"] }); if (feedKey === `b:${b.id}`) go("all"); } }}collapsed={false} onToggle={() => setDrawerOpen(false)} /></div>
        </SheetContent>
      </Sheet>

      <div className="stream-reader desk-reader min-w-0 flex-1 space-y-3">
        <div className="desk-heading sticky top-16 z-10 -mx-1 flex h-14 min-w-0 items-center gap-2 bg-background px-1">
          <Button size="sm" variant="outline" className="lg:hidden shrink-0" onClick={() => setDrawerOpen(true)} aria-label={t("Open feeds")}><PanelLeft /><span className="hidden sm:inline">{t("Feeds")}</span></Button>
          <div className="mr-auto min-w-0">
            {isComponentFeed(feedKey) && <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-muted-foreground">{t("Ship layers")}</div>}
            <h2 className="min-w-0 truncate text-xl sm:text-2xl font-semibold leading-tight tracking-[-0.02em]" data-edition={edition} title={edition?t("Today in Maritime"):label}>{edition?t("Today in Maritime"):label}</h2>
          </div>
          {view==="relevant"&&<div className="desk-watch"><WatchButton/></div>}
          {switcher}
          {canExport() && <><Popover><PopoverTrigger asChild><Button variant="ghost" size="icon" aria-label={t("More actions")} title={t("More actions")}><MoreHorizontal /></Button></PopoverTrigger><PopoverContent align="end" className="flex w-72 flex-col items-stretch gap-2">          {canBrief(feedKey) && !q && <Button size="sm" variant="outline" onClick={() => setBriefOpen(true)}><Sparkles className="h-3.5 w-3.5" />{t("Brief")}</Button>}
          <Button size="sm" variant="outline" onClick={readAll} title={t("Mark all shown as read")}><CheckCheck className="h-3.5 w-3.5" />{t("Mark all read")}</Button>
          {!q && !feedKey.startsWith("ai:") && (
            <Button size="sm" variant="outline" aria-pressed={!!alertRule?.enabled} title={t("Notify me in the app (bell icon) about new gaps, KEV CVEs or high relevance in this feed.")}
              onClick={() => setRule(feedKey, alertRule?.enabled ? null : { enabled: true, onGap: true, onKev: true, minRelevance: null })}>
              {alertRule?.enabled ? <Bell className="h-3.5 w-3.5 text-teal" /> : <BellOff className="h-3.5 w-3.5" />}{alertRule?.enabled ? t("Alerts on") : t("Alerts")}
            </Button>
          )}
          <MutePopover feedKey={feedKey} feedName={label} sources={sources} mutes={allMutes} mutedCount={mutedCount} onChange={() => qc.invalidateQueries({ queryKey: ["mutes"] })} />
          {feedKey.startsWith("b:") && <>
            <Button size="sm" variant="outline" onClick={() => exportBoard(feedKey.slice(2), "json")}><Download className="h-3.5 w-3.5" />JSON</Button>
            <Button size="sm" variant="outline" onClick={() => exportBoard(feedKey.slice(2), "csv")}><Download className="h-3.5 w-3.5" />CSV</Button>
          </>}
          <Button size="sm" variant="outline" onClick={snapshot} disabled={!!busy}><Download className="h-3.5 w-3.5" />{t("Evaluation snapshot")}</Button>
          {isOwner && <Button size="sm" variant="outline" onClick={runQueue} disabled={!!busy || !queued || !left}>{busy === "queue" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}{t("Analyse queue ({n})", { n: queued })}</Button>}
</PopoverContent></Popover></>}
          {isOwner ? <Button size="sm" aria-label={t("Refresh")} className="shrink-0" variant="ghost" onClick={runFetch} disabled={!!busy} title={t("Check the next sources now, then analyse up to three relevant items (the automatic update every 3 hours does this for everyone)")}>{busy === "fetch" ? <Loader2 className="animate-spin" /> : <RefreshCw />}<span className="hidden sm:inline">{t("Refresh")}</span></Button>
            : <span className="hidden shrink-0 items-center gap-1.5 text-[12px] text-muted-foreground sm:inline-flex" title={t("Sources are checked every 3 hours. Pending analyses can run between checks.")}>
                <RefreshCw className="h-3.5 w-3.5" />{sched.data?.configured ? (sched.data.last ? t("Updates every 3 hours · last {time}", { time: new Date(sched.data.last).toLocaleTimeString(LOCALE[lang], { hour: "2-digit", minute: "2-digit" }) }) : t("Updates every 3 hours")) : t("Updated by the team")}</span>}
        </div>
        {freshNews > 0 && <button type="button" onClick={() => { refresh(); window.scrollTo({ top: 0, behavior: "smooth" }); }}
          className="sticky top-16 z-10 mx-auto flex items-center gap-2 rounded-full border border-primary/40 bg-primary px-4 py-1.5 text-[13px] font-medium text-primary-foreground shadow-md ease-ui hover:opacity-90" aria-live="polite">
          <RefreshCw className="h-3.5 w-3.5" />{t(freshNews === 1 ? "1 new item — show" : "{n} new items — show", { n: freshNews })}
        </button>}
        {isOwner && paused.data && <AiPausedNotice reason={paused.data} />}
        {isOwner && oldRule > 0 && view === "relevant" && <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-card px-4 py-3 text-[13px]">
          <span className="min-w-0 flex-1"><span className="font-medium">{t("{n} items were judged with the older, looser rule.", { n: oldRule })}</span> <span className="text-muted-foreground">{t("The rule now requires a cyber-security link to a part of your ship (maritime, or technology a listed part runs on). Analyses are kept for items set aside.")}</span></span>
          <Button size="sm" variant="outline" onClick={recheckOld} disabled={!!busy}>{busy === "retriage" ? <Loader2 className="animate-spin" /> : null}{t("Re-check now")}</Button>
        </div>}
        {isOwner && view === "relevant" && !loading && <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <Link to="/overview" className="hover:underline">{t("Awaiting screening")} {waiting} · {t("Awaiting analysis")} {queued} · {t("Over 7 days")} {queueStats.old}</Link>
            {queueStats.collected && <span>{t("Last successful source check")} {queueStats.collected}</span>}
            {queueStats.analysed && <span>{t("Last completed analysis")} {queueStats.analysed}</span>}
          </div>}

        {q && (
          <div className="flex flex-wrap items-center gap-1.5 rounded-lg border bg-card p-2 text-xs">
            <span className="text-muted-foreground">{t("Search in")}</span>
            <div className="flex rounded-md border p-0.5">
              <button onClick={() => navigate({ search: { ...search, scope: undefined } })} className={cn("rounded px-2 py-0.5", scopeAll && "bg-muted font-medium")}>{t("all accessible news")}</button>
              <button disabled={feedKey === "search" || feedKey === "all"} onClick={() => navigate({ search: { ...search, scope: "feed" } })} className={cn("rounded px-2 py-0.5 disabled:opacity-40", !scopeAll && "bg-muted font-medium")}>{t("this feed")}{feedKey !== "search" && feedKey !== "all" ? ` (${feedLabel(feedKey, ctx)})` : ""}</button>
            </div>
            {parsed.filters.map((f) => <Chip key={f.raw} onRemove={() => navigate({ search: { ...search, q: removeToken(q, f.raw) || undefined } })}>{f.key}:{f.value}</Chip>)}
            {parsed.phrases.map((p) => <Chip key={p} onRemove={() => navigate({ search: { ...search, q: removeToken(q, `"${p}"`) || undefined } })}>“{p}”</Chip>)}
            {parsed.excludes.map((p) => <Chip key={p} tone="neg" onRemove={() => navigate({ search: { ...search, q: removeToken(q, `-${p}`) || undefined } })}>not {p}</Chip>)}
            {hits.isFetching && <Loader2 className="h-3 w-3 animate-spin" />}
            <span className="text-muted-foreground">{shown.length===1?t("1 result"):t("{n} results", { n: shown.length })}</span>
            {isOwner && <Button size="sm" variant="ghost" className="ml-auto h-7" onClick={() => { setBuilder({ name: q.slice(0, 60), icon: "sparkles", definition: queryToDefinition(q), alert: {} }); setBuilderOpen(true); }}><Save className="h-3.5 w-3.5" />{t("Save search")}</Button>}
            <button aria-label={t("Clear search")} onClick={() => navigate({ search: { f: feedKey === "search" ? "all" : feedKey } })} className="rounded p-1 hover:bg-muted"><X className="h-3.5 w-3.5" /></button>
          </div>
        )}
        {entities.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {entities.map((e) => (
              <button key={e.label + e.sub} onClick={() => e.insight ? setInsight(e.insight) : e.query && navigate({ search: { ...search, q: e.query } })}
                className="flex items-center gap-2 rounded-md border bg-card px-2.5 py-1.5 text-left text-xs hover:bg-muted">
                <span className="text-[11.5px] text-muted-foreground">{e.sub}</span><span className="font-medium">{e.label}</span>
              </button>
            ))}
          </div>
        )}

        {view === "relevant" && <NewsTopics active={techF==="any"?topic:null} choose={chooseTopic} previous={previous}/>}
        {view==="relevant" && topic==="areas" && !!watch.areas.length && <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          {t("Mentions of")} {SEA_AREAS.filter(x=>watch.areas.includes(x.id)).map(x=>t(x.name)).join(" · ")}
          <WatchButton setup="areas"/>
        </div>}
        <div className="stream-controls flex min-w-0 flex-wrap items-center gap-3"><Popover><PopoverTrigger asChild><Button size="sm" variant="ghost" className="px-0"><SlidersHorizontal />{t("Filters")}</Button></PopoverTrigger><PopoverContent align="start" className="w-80 max-w-[calc(100vw-2rem)]"><div className="flex flex-col gap-3 text-xs">
          <div className="flex rounded-md border p-0.5">
            {([["relevant", "Relevant"], ["pipeline", "In pipeline"], ["not_relevant", "Not relevant"], ["all", "All"]] as const).filter(([v]) => isOwner || v === "relevant").map(([v, l]) => (
              <button key={v} onClick={() => { setView(v); setTopic("all"); setTechF("any"); }} className={cn("rounded px-2 py-1", view === v && "bg-muted font-medium")}>{t(l)}</button>
            ))}
          </div>
          <select className={sel} value={range} onChange={(e) => setRange(e.target.value as keyof typeof RANGES)} aria-label={t("Time range")}>{Object.entries(RANGES).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}</select>
          <select className={sel} value={liveF} onChange={(e) => setLiveF(e.target.value as "any" | "live" | "backfill")} aria-label={t("Live or backfill")}><option value="any">{t("Live + backfill")}</option><option value="live">{t("Live only")}</option><option value="backfill">{t("Backfill only")}</option></select>
          <select className={sel} value={techF} onChange={(e) => {setTopic("all");setTechF(e.target.value as "any" | "maritime" | "technology" | "shore");}} aria-label={t("Relevance basis")}><option value="any">{view === "relevant" ? t("Maritime and shore") : t("All")}</option><option value="maritime">{t("Maritime-specific")}</option><option value="technology">{t("Technology-relevant only")}</option><option value="shore">{t("Shore & company incidents")}</option></select>
          <select className={sel} value={fwF} onChange={(e) => setFwF(e.target.value as typeof fwF)} aria-label={t("MITRE framework")}><option value="any">{t("Any MITRE framework")}</option><option value="ATT&CK ICS">{t("ATT&CK for ICS techniques")}</option><option value="ATT&CK Enterprise">{t("ATT&CK Enterprise techniques")}</option><option value="ATLAS">{t("ATLAS (AI/ML) techniques")}</option><option value="EMB3D">{t("EMB3D (embedded device) threats")}</option></select>
          <select className={sel} value={kindF} onChange={(e) => setKindF(e.target.value as NewsKind | "any")} aria-label={t("Content type")}><option value="any">{t("Any content type")}</option>{(Object.keys(NEWS_KIND_LABEL) as NewsKind[]).map((k) => <option key={k} value={k}>{t(NEWS_KIND_LABEL[k])}</option>)}</select>
          <label className="flex items-center gap-1"><input type="checkbox" checked={unread} onChange={(e) => setUnread(e.target.checked)} />{t("Unread only")}</label>
          {isComponentFeed(feedKey) && <label className="flex items-center gap-1" title={t("Also show news about parts this component depends on")}><input type="checkbox" checked={downstream} onChange={(e) => navigate({ search: { ...search, ds: e.target.checked || undefined } })} />{t("Include parts it depends on")}</label>}
          {mutedCount > 0 && <span className="text-muted-foreground">{t("{n} muted", { n: mutedCount })}</span>}

        </div>

</PopoverContent></Popover><span role="status" className="whitespace-nowrap text-xs text-muted-foreground">{loading ? "…" : shown.length===1?t("1 story"):t("{n} stories", { n: shown.length })}</span>
          <div className="ml-auto flex items-center gap-2">
            <div className="flex rounded-md border p-0.5" role="group" aria-label={t("Layout")}>
              {([["list", LayoutList, "Title only"], ["magazine", Newspaper, "Magazine"], ["cards", Rows3, "Cards"]] as const).map(([v, I, l]) => (
                <button key={v} title={t(l)} aria-label={t(l)} aria-pressed={layout === v} onClick={() => setLayout(v)} className={cn("grid size-8 place-items-center rounded", layout === v && "bg-muted")}><I className="h-3.5 w-3.5" /></button>
              ))}
            </div>
          </div>
          {!(q && parsed.text) && <select className="min-h-9 max-w-[42%] bg-background text-[13px]" value={sort} title={sort==="recommended"?t("Recent coverage first, with unverified claims listed separately at the end."):t("Sort")} onChange={e=>setSort(e.target.value as typeof sort)} aria-label={t("Sort")}>
            <option value="recommended">{t("Recommended")}</option><option value="newest">{t("Newest")}</option><option value="priority">{t("Priority")}</option>
          </select>}
          {(topic!=="all" || view !== "relevant" || techF !== "any" || range !== "all" || unread || liveF !== "any" || kindF !== "any" || fwF !== "any") && <Button size="sm" variant="ghost" className="px-1 text-primary" onClick={() => { setView("relevant"); setTechF("any"); setTopic("all");setRange("all"); setUnread(false); setLiveF("any"); setKindF("any"); setFwF("any"); navigate({ search: { f: feedKey, id: search.id }, resetScroll: false }); }}>{t("Clear all")}</Button>}</div>
        <div className="flex flex-wrap gap-1.5 empty:hidden">
          {view !== "relevant" && <Chip onRemove={() => { setView("relevant"); setTechF("any"); }}>{t(({ pipeline: "In pipeline", not_relevant: "Not relevant", all: "All" } as Record<string, string>)[view] ?? view)}</Chip>}
          {techF !== "any" && <Chip onRemove={()=>setTechF("any")}>{t(techF==="technology"?"Technology-relevant only":techF==="maritime"?"Maritime-specific":"Shore & company incidents")}</Chip>}
          {range !== "all" && <Chip onRemove={() => setRange("all")}>{t(RANGES[range])}</Chip>}
          {unread && <Chip onRemove={() => setUnread(false)}>{t("Unread")}</Chip>}
          {liveF !== "any" && <Chip onRemove={() => setLiveF("any")}>{liveF}</Chip>}
          {kindF !== "any" && <Chip onRemove={() => setKindF("any")}>{t(NEWS_KIND_LABEL[kindF])}</Chip>}
          {fwF !== "any" && <Chip onRemove={() => setFwF("any")}>{fwF}</Chip>}
          {downstream && <Chip onRemove={() => navigate({ search: { ...search, ds: undefined } })}>{t("Incl. dependent parts")}</Chip>}
        </div>
        {view==="relevant" && topic==="all" && feedKey==="all" && !q && <PersonaliseNews showMine={()=>chooseTopic("mine")}/>}
        {headlines.length ? <section className="space-y-3">
          <p role="status" className="text-xs text-muted-foreground">{t("Recent reports · loading the full archive")}</p>
          {headlines.map(h=><article key={h.id} className="card-surface relative space-y-2 p-5">
            <p className="text-xs text-muted-foreground">{shortSource(h.source)} · {new Date(h.date).toLocaleDateString(LOCALE[lang])}</p>
            <h3 className="text-lg font-semibold leading-snug"><Link className="after:absolute after:inset-0 after:content-['']" to="/news/$id" params={{id:h.id}}>{h.title}</Link></h3>
          </article>)}
        </section> : firstStories.length ? <section className="space-y-3">
          <p role="status" className="text-xs text-muted-foreground">{t("Recent reports · loading the full archive")}</p>
          {firstStories.map(c=>{
            const depth=contentDepth(c.source);
            return <article key={c.item.id} className="card-surface relative space-y-2 p-5">
              <p className="text-xs text-muted-foreground">{shortSource(c.source?.name)} · {new Date(c.date).toLocaleDateString(LOCALE[lang])} · {t(DEPTH_LABEL[depth])}</p>
              <h3 className="text-lg font-semibold leading-snug"><Link className="after:absolute after:inset-0 after:content-['']" to="/news/$id" params={{id:c.item.id}}>{c.item.title}</Link></h3>
              {depth!=="title"&&<p className="line-clamp-2 text-sm leading-relaxed text-muted-foreground">{cleanSnippet(c.item.summary||"")}</p>}
              <button type="button" className="relative z-[1] min-h-10 rounded-lg border px-3 text-xs font-medium text-primary" onClick={()=>setPreviewId(c.item.id)}>{t("Quick view")}</button>
            </article>;
          })}
        </section> : loading || (topic==="mine"&&watchLoading) ? <div className="divide-y overflow-hidden rounded-2xl border bg-card">{[0,1,2,3,4].map(i=><div key={i} className="flex gap-6 px-5 py-4"><Skeleton className="h-9 w-32" /><div className="flex-1 space-y-2"><Skeleton className="h-4 w-3/4" /><Skeleton className="h-3 w-full" /></div><Skeleton className="h-9 w-20" /></div>)}</div>
          : feedError ? <EmptyState title={t("News could not load")}><p>{t("Your saved data is unchanged. Please try again.")}</p><Button variant="outline" onClick={()=>retryFeed()}>{t("Retry")}</Button></EmptyState>
          : topic==="areas"&&!watch.areas.length ? <div className="card-surface space-y-3 p-6 text-sm"><h3 className="text-lg font-semibold">{t("My areas")}</h3><p>{t("Choose the sea areas you follow. Stories match place names, without using your location.")}</p><WatchButton setup="areas"/></div>
          : topic==="mine"&&!configured ? <div className="card-surface space-y-3 p-6 text-sm"><h3 className="text-lg font-semibold">{t("For you")}</h3><p>{t("Choose a sea area, ship system or topic to start your personal feed.")}</p><WatchButton setup="personal"/></div>
          : topic==="mine"&&emptyShip&&!shown.length?<Link className="block p-5 text-sm text-primary" to="/vessel">{t("No equipment listed yet")} →</Link>
          : !shown.length ? <EmptyState title={isComponentFeed(feedKey) ? t("No news names {name} yet", { name: label }) : t("No items match")}>{isComponentFeed(feedKey) && !downstream && (counts[`pot:${feedKey}`] ?? 0) > 0 ? <Button variant="outline" onClick={() => navigate({ search: { ...search, ds: true } })}>{t("Show {n} items about parts it depends on", { n: counts[`pot:${feedKey}`] ?? 0 })}</Button> : q ? t("Try fewer words or clear filters. Search includes only news available in your view.") : cards.length ? t("Try widening the filters or time range.") : isOwner ? t("Press Refresh to collect the first items from your sources.") : t("New items arrive with the automatic update every 3 hours.")}</EmptyState>
          : <div ref={listRef} className={cn("mb-10",edition?"desk-edition":layout==="cards" ? "space-y-3" : "divide-y border-y")}>
            {shown.slice(0, limit).map((c, i) => {
              const g = cveGroups.get(c.item.id);
              if (g && g.first !== c.item.id && !openGroups.has(g.key)) return null;
              return <div key={c.item.id} className={cn("reader-row divide-y divide-border/70",edition && i<4 && (i===0?"desk-lead-slot":"desk-side-slot"))}>{g && g.first === c.item.id && <button onClick={() => setOpenGroups((o) => { const n = new Set(o); n.has(g.key) ? n.delete(g.key) : n.add(g.key); return n; })} className="flex w-full items-center gap-2 bg-muted/30 px-5 py-2 text-left text-[12px] text-muted-foreground ease-ui hover:bg-muted/50" aria-expanded={openGroups.has(g.key)}><span className="font-semibold text-foreground">{g.product}</span><span>{t("{n} related CVEs", { n: g.n })}</span><span className="text-primary">{openGroups.has(g.key) ? t("collapse") : t("show all")}</span></button>}
              <Item idx={i} cover={edition && i<4} preview={()=>setPreviewId(c.item.id)} c={c} layout={layout} focused={i === cursor} snippet={hitMap.get(c.item.id)?.snippet} via={q ? matchedVia(expanded, hitMap.get(c.item.id)?.matched) : []} note={boardNote(c.item.id)} saved={boardItems.some((b) => b.item_id === c.item.id)}
                busy={busy === c.item.id} onAnalyse={isOwner ? () => analyseOne(c.item.id) : undefined} onRetry={async () => { await doRetry({ data: { itemId: c.item.id } }); refresh(); }}
                also={also.get(c.item.id) ?? NO_CARDS}
                logo={!!c.item.image_url && sharedImages.has(c.item.image_url)}
                patch={async (p) => { await patch(c.item.id, p); if (p.is_read !== undefined) for (const m of also.get(c.item.id) ?? []) await patch(m.item.id, { is_read: p.is_read }); }} onBoard={() => setBoardFor(c.item.id)} onInsight={setInsight} onOpen={() => openItem(c)} names={components} /></div>;
            })}
            {limit < shown.length && <div ref={more} className="py-4 text-center text-xs text-muted-foreground"><button type="button" className="rounded-lg border px-4 py-2" onClick={()=>setLimit(n=>n+STEP)}>{t("Show more stories")}</button></div>}
          </div>}
      </div>

      {preview && <NewsPreview c={preview} related={also.get(preview.item.id)??NO_CARDS} close={()=>setPreviewId(null)} />}
      {builderOpen && <Suspense fallback={<Skeleton className="h-10 w-full" />}><FeedBuilder open={builderOpen} onOpenChange={(o) => { setBuilderOpen(o); if (!o) setBuilder(null); }} initial={builder} cards={base} components={components} sources={sources} kb={kb.data ?? []}
        onSave={saveFeed} onDelete={async (id) => { await deleteAiFeed(id); setBuilderOpen(false); setBuilder(null); qc.invalidateQueries({ queryKey: ["ai_feeds"] }); go("all"); }} /></Suspense>}
      {insight && <Suspense fallback={<Skeleton className="h-10 w-full" />}><InsightPanel insight={insight} onClose={() => setInsight(null)} cards={cards} components={components} kb={kb.data ?? []} onOpenFeed={(k) => { setInsight(null); go(k); }} onInsight={setInsight} /></Suspense>}
      {boardFor && <Suspense fallback={<Skeleton className="h-10 w-full" />}><BoardPicker itemId={boardFor} title={boardTitle} boards={boards} boardItems={boardItems} onClose={() => setBoardFor(null)}
        onSave={async ({ boardIds, newBoard, note }) => {
          if (!boardFor) return;
          const itemId = boardFor;
          const previous = [...boardItems];
          try {
            const ids = [...boardIds];
            if (newBoard) ids.push((await createBoard(newBoard)).id);
            const current = previous.filter((b) => b.item_id === itemId).map((b) => b.board_id);
            await qc.cancelQueries({ queryKey: ["board_items"] });
            qc.setQueryData(["board_items"], [...previous.filter(b=>b.item_id!==itemId), ...ids.map(board_id=>({board_id,item_id:itemId,note,added_at:new Date().toISOString()}))]);
            setBoardFor(null);
            await Promise.all([...ids.map((b) => addToBoard(b, itemId, note)), ...current.filter((b) => !ids.includes(b)).map((b) => removeFromBoard(b, itemId))]);
            toast.success(ids.length ? `Saved to ${ids.length} board${ids.length > 1 ? "s" : ""}` : "Removed from boards", { action: { label: "Undo", onClick: async () => {
              try {
                const old = previous.filter(b=>b.item_id===itemId);
                qc.setQueryData(["board_items"],previous);
                await Promise.all([...ids.filter(id=>!current.includes(id)).map(id=>removeFromBoard(id,itemId)),...old.map(b=>addToBoard(b.board_id,itemId,b.note))]);
              } catch { toast.error("Could not undo board save"); }
              qc.invalidateQueries({queryKey:["board_items"]});
            } } });
          } catch (e) { qc.setQueryData(["board_items"],previous); toast.error((e as Error).message); }
          qc.invalidateQueries({ queryKey: ["boards"] }); qc.invalidateQueries({ queryKey: ["board_items"] });
        }} /></Suspense>}
      <BriefPanel open={briefOpen} onOpenChange={setBriefOpen} feedKey={feedKey} feedLabel={label} cards={shown} />
    </div>
  );
}

function Chip({ children, onRemove, tone }: { children: React.ReactNode; onRemove: () => void; tone?: "neg" }) {
  const t = useT();
  return <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[11px]", tone === "neg" && "border-destructive/40 text-destructive")}>{children}<button aria-label={t("Remove filter")} onClick={onRemove}><X className="h-3 w-3" /></button></span>;
}

function MutePopover({ feedKey, feedName, sources, mutes, mutedCount, onChange }: { feedKey: string; feedName: string; sources: { id: string; name: string }[]; mutes: { id: string; feed_key: string | null; kind: string; value: string }[]; mutedCount: number; onChange: () => void }) {
  const [kw, setKw] = useState(""); const [src, setSrc] = useState(""); const [global, setGlobal] = useState(false);
  const t = useT();
  const relevant = mutes.filter((m) => m.feed_key === null || m.feed_key === feedKey);
  const add = async (kind: "keyword" | "source", value: string) => {
    if (!value) return;
    try { await addMute({ feed_key: global ? null : feedKey, kind, value }); setKw(""); setSrc(""); onChange(); } catch (e) { toast.error((e as Error).message); }
  };
  return (
    <Popover>
      <PopoverTrigger asChild><Button size="sm" variant="outline"><VolumeX className="h-3.5 w-3.5" />{t("Mute")}{mutedCount ? ` (${mutedCount})` : ""}</Button></PopoverTrigger>
      <PopoverContent className="w-80 space-y-2 text-xs">
        <div className="font-medium">{t("Mute filters")}</div>
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={global} onChange={(e) => setGlobal(e.target.checked)} />{t("Apply to all feeds (otherwise only “{name}”)", { name: feedName })}</label>
        <div className="flex gap-1.5"><input value={kw} onChange={(e) => setKw(e.target.value)} placeholder={t("Keyword, e.g. crypto")} className="h-7 flex-1 rounded border bg-background px-2" /><Button size="sm" className="h-7" onClick={() => add("keyword", kw.trim())}>{t("Mute")}</Button></div>
        <div className="flex gap-1.5"><select aria-label={t("Source to mute")} value={src} onChange={(e) => setSrc(e.target.value)} className="h-7 flex-1 rounded border bg-background px-1.5"><option value="">{t("Source…")}</option>{sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select><Button size="sm" className="h-7" onClick={() => add("source", src)}>{t("Mute")}</Button></div>
        <ul className="space-y-1">{relevant.map((m) => (
          <li key={m.id} className="flex items-center gap-2"><Badge>{m.feed_key ? t("this feed") : t("global")}</Badge><span className="flex-1 truncate">{m.kind === "source" ? `source: ${sources.find((s) => s.id === m.value)?.name ?? m.value}` : `“${m.value}”`}</span>
            <button aria-label={t("Unmute")} onClick={async () => { await deleteMute(m.id); onChange(); }} className="rounded p-0.5 hover:bg-muted"><X className="h-3 w-3" /></button></li>
        ))}</ul>
      </PopoverContent>
    </Popover>
  );
}

type ItemProps = { cover:boolean; preview:()=>void; logo: boolean; via: string[]; c: FeedCard; also: FeedCard[]; idx: number; layout: Layout; focused: boolean; snippet: string | undefined; note: string | undefined; saved: boolean; busy: boolean; names: { id: string; name: string; short_name?: string | undefined }[];
  onAnalyse: (() => void) | undefined; onRetry: () => void; patch: (p: Parameters<typeof updateItem>[1]) => void; onBoard: () => void; onInsight: (i: Insight) => void; onOpen: () => void };


/** Cover image from the publisher (URL only, loaded directly), or a calm source tile when there is none. */
function Thumb({ src, source, paper = false, className, onBroken }: { src: string | null | undefined; source: string; paper?: boolean; className?: string; onBroken?: () => void }) {
  const [broken, setBroken] = useState(false);
  let h = 0; for (const ch of source) h = (h * 31 + ch.charCodeAt(0)) % 360;
  // The tile always sits underneath, so a slow, transparent or broken image never leaves an empty box.
  return (
    <div aria-hidden className={cn("relative grid h-full w-full place-items-center text-[15px] font-semibold tracking-wide text-white/85", className)} style={{ background: `linear-gradient(135deg, oklch(0.36 0.07 ${200 + (h % 60)}), oklch(0.24 0.05 ${220 + (h % 40)}))` }}>
      {/* A plain icon when the publisher's image is missing or fails to load (initials such as "NA" read as "not available"). */}
      {paper ? <GraduationCap className="h-6 w-6 text-white/80" /> : <Newspaper className="h-6 w-6 text-white/70" />}
      {src && !broken && <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => { setBroken(true); onBroken?.(); }} className="absolute inset-0 h-full w-full object-cover" />}
    </div>
  );
}

const SEVERITY = {
  act: "var(--destructive)",
  watch: "var(--warning-foreground)",
  background: "var(--muted-foreground)",
};
const LAYER_SHORT: Record<string, string> = { "1": "Physical", "2": "Autonomy", "3": "Decision support" };
const KIND_PILL: Partial<Record<NewsKind, string>> = { observed_attack: "text-warning-foreground dark:text-warning", vulnerability: "text-primary", guidance: "text-teal", hypothetical: "text-muted-foreground", security: "text-primary" };

function Item(p: ItemProps) {
  const {saved,toggleLater,ready}=useWatch();
  const { c } = p; const it = c.item;
  const { t, lang } = useI18n();
  const hours = Math.max(0, (Date.now() - Date.parse(c.date)) / 3600e3);
  const date = hours < 1 ? t("{n} min ago", { n: Math.max(1, Math.floor(hours * 60)) }) : hours < 24 ? t("{n} h ago", { n: Math.floor(hours) }) : hours < 24 * 14 ? t("{n} d ago", { n: Math.floor(hours / 24) }) : new Date(c.date).toLocaleDateString(LOCALE[lang], { day: "numeric", month: "short" });
  const kind = kindOf(c);
  const depth = contentDepth(c.source);
  const rel = relatedComponents(c.ext?.validated);
  // Only parts with security evidence get a chip; parts that are merely mentioned stay on the item page.
  const comps = c.item.triage_criterion === "shore" || isUnverifiedClaim(c) || headline(it.title).claim ? [] : rel.evidence;
  const attacks = useMemo(() => timed("feed:tags", () => attackTags(it, c.ext?.validated, kind)), [it, c.ext, kind]);
  // A name, not a phrase: long extracted "actors" ("Frontier AI models Booz Allen test") are not shown as a tag.
  const isName = (x: string) => x.length <= 28 && x.trim().split(/\s+/).length <= 3;
  const actor = c.actors.find(isName) ?? c.malware.find(isName);
  const urgency = isUnverifiedClaim(c) ? {level:"background" as const,reasons:["This is a third-party claim. Verify it with the organisation before taking action."]} : articleUrgency(c.item, kind, c.ext?.validated, c.kev);
  const shore = c.item.triage_criterion === "shore";
  const hl = headline(it.title);
  const headlineOf = useHeadline();
  const headText = versionedTitle(headlineOf(it.title),it.url);
  const claim = isUnverifiedClaim(c) || !!hl.claim;
  // The CVE id an NVD title starts with moves into its chip, so the headline can say what the flaw is.
  const cveIds = c.cves.length ? c.cves : hl.cve ? [hl.cve] : [];
  const cve = (kind === "vulnerability" || hl.cve) && !c.kev.length ? cveIds[0] : undefined;
  const short = (id: string) => { const x = p.names.find((n) => n.id === id); return x?.short_name || x?.name || id; };
  const working = ["extracting", "triaging"].includes(it.status);
  const compact = p.layout === "list";
  // A publisher image that fails to load drops the tile instead of showing an empty placeholder.
  const [imgBroken, setImgBroken] = useState(false);
  const summary = depth === "title" ? "" : cleanSnippet(p.snippet?.replace(/[«»]/g, "") || it.ai_summary || it.summary);
  // The card names the publisher only ("ransomware.live", "arXiv"); the full source name is in the tooltip.
  const source = publisherLabel(c.source?.name) || t("Source");
  const paper = isPaperSource(c.source);
  const fresh = isNewItem(it);
  const tone = paper ? "var(--feed-paper)" : "var(--feed-news)";
  const ring = fresh ? "var(--feed-new)" : tone;
  const lead = comps[0];
  const leadLayer = lead?.split(".")[0] ?? "";
  const sev = SEVERITY[urgency.level];
  const photo = !!it.image_url && !imgBroken && !p.logo && depth !== "full" && !paper && !/logo|icon|favicon|placeholder|default/i.test(it.image_url);
  const areas = compact ? [] : areaNames(c.text);
  const area = areas[0] ? t(areas[0]) : "";
  const onShip = lead && it.report_id && <Link to="/architecture" search={{item:it.report_id}} title={t("View on ship")} className="inline-flex min-h-8 items-center gap-1.5 text-muted-foreground hover:text-primary"><Ship className="size-3.5"/>{t("View on ship")}</Link>;
  const tools = (
      <div className="stream-more flex max-w-full flex-wrap items-center text-muted-foreground">
      {p.onAnalyse && ["queued", "not_relevant", "relevant"].includes(it.status) && !c.ext && <Button size="sm" variant="ghost" className="h-7 text-xs" disabled={p.busy} onClick={p.onAnalyse}>{p.busy ? <Loader2 className="animate-spin" /> : <Sparkles />}{t("Analyse")}</Button>}
      {it.status === "failed" && <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={p.onRetry}><RotateCcw />{t("Retry")}</Button>}
      {canExport() && <><Button size="icon" variant="ghost" className="size-8" aria-label={it.starred ? t("Unstar") : t("Star")} title={it.starred ? t("Unstar") : t("Star")} onClick={() => p.patch({ starred: !it.starred })}><Star className={cn(it.starred && "fill-current text-warning")} /></Button>
      <Button size="icon" variant="ghost" className="size-8" aria-label={t("Save to board")} title={t("Save to board")} onClick={p.onBoard}><Bookmark className={cn(p.saved && "fill-current text-teal")} /></Button>
      <Button size="icon" variant="ghost" className="size-8" aria-label={it.is_read ? t("Mark unread") : t("Mark read")} title={it.is_read ? t("Mark unread") : t("Mark read")} onClick={() => p.patch({ is_read: !it.is_read })}><CheckCheck /></Button>
      <Button size="icon" variant="ghost" className="size-8" aria-label={t("Not relevant")} title={it.user_feedback === "not_relevant" ? t("Marked not relevant") : t("Not relevant")} onClick={() => p.patch({ user_feedback: it.user_feedback === "not_relevant" ? null : "not_relevant", feedback_at: new Date().toISOString() })}><EyeOff className={cn(it.user_feedback === "not_relevant" && "text-primary")} /></Button></>}
      <Button asChild size="icon" variant="ghost" className="size-8" title={t("Open the original")}><a href={it.url} target="_blank" rel="noreferrer" aria-label={t("Open the original")}><ExternalLink /></a></Button>
      </div>
  );
  const details = <>
        <div className="stream-tags">
          {area&&<span title={t("Mentions of")+" "+areas.map(x=>t(x)).join(", ")}>{area}</span>}
          {lead ? <span className="font-medium text-foreground/85" title={[t(LAYER_SHORT[leadLayer] ?? "Ship"),comps.map(short).join(", ")].join(" · ")}>
            <span className="mr-1.5 text-xs font-semibold" style={{color:`var(--layer-${leadLayer || "1"})`}}>L{leadLayer}</span>
            {short(lead)}{comps.length > 1 && <span className="ml-1 text-muted-foreground">+{comps.length - 1}</span>}
          </span> : <span>{shore ? t("Shore & company incidents") : t("No ship part")}</span>}
          {!compact && <>
          {depth !== "full" && <span className="text-[11px] text-muted-foreground" title={t(DEPTH_HINT[depth])}>{t(DEPTH_LABEL[depth])}</span>}
          {c.kev.length > 0 && <span className="font-semibold text-destructive" title={t("Listed in CISA Known Exploited Vulnerabilities: {ids}", { ids: c.kev.join(", ") })}>{t("Known exploited")}</span>}
          {cve && <span className="font-mono text-[11px] text-primary" title={cveIds.join(", ")}>{cve}{cveIds.length > 1 ? ` +${cveIds.length - 1}` : ""}</span>}
          {claim && <span className="font-medium text-[#8a6a3e] dark:text-[#e0c49a]" title={t("The group's own claim on its leak site; not confirmed by the victim or another source")}>{t("Unverified claim")}</span>}
          {paper && <span className="font-medium text-[#8e74e6] dark:text-[#c4b5fd]" title={t("Academic paper (preprint or journal); the abstract is what was analysed")}>{t("Research paper")}</span>}
          {isSectorTrend(it.title) ? <span className="text-primary">{t("Sector trend")}</span> : !claim && KIND_PILL[kind] && <span className={cn("font-medium", KIND_PILL[kind])} title={t(NEWS_KIND_HINT[kind])}>{t(NEWS_KIND_LABEL[kind])}</span>}
          {!claim && attacks.map((a) => <span key={a} className="font-medium text-[#c62f35] dark:text-[#ff8a8e]" title={t("Attack type, from the same fixed rules as the scenario")}>{t(a)}</span>)}
          {c.newToModel > 0 && <span className="font-medium text-teal" title={t("Technique and ship part pairs the threat model does not cover yet")}>{t("New attack path")}</span>}
          {actor && <span className="text-foreground/80" title={c.actors.includes(actor) ? t("Threat actor named in the analysis") : t("Malware named in the analysis")}>{actor}</span>}
          {working && <span className="inline-flex items-center gap-1"><Loader2 className="h-3 w-3 animate-spin" />{t("Analysing")}</span>}
          {it.status === "failed" && <span className="inline-flex items-center gap-1 text-destructive" title={it.error || t("Hover or open the item for the reason")}><CircleAlert className="h-3 w-3" />{t("Analysis failed")}</span>}
          </>}
        </div>
        {/* The other outlets' reports of this story; each opens that report's own page. */}
        {p.also.length > 0 && !compact && <div className="relative z-[1] mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11.5px] text-muted-foreground">
          <Newspaper className="h-3.5 w-3.5 shrink-0" /><span>{arxivEdition(it.url)?t("Other versions"):t("Also covered by")}</span>
          {p.also.slice(0, 8).map((m) => <Link key={m.item.id} to="/news/$id" params={{ id: m.item.id }} title={headlineOf(m.item.title)}
            className="text-foreground/80 hover:text-primary underline underline-offset-4 decoration-border">{versionedTitle(shortSource(m.source?.name).split(" · ")[0] || t("Source"),m.item.url)}</Link>)}
          {p.also.length > 8 && <span>+{p.also.length - 8}</span>}
        {arxivEdition(it.url) && <span className="w-full">{t("The stream counts these versions as one story.")}</span>}
        </div>}
  </>;
  if (p.cover) return <CoverStory lead={p.idx===0} idx={p.idx} focused={p.focused}
    title={headText} source={source} date={it.published_at?date:t("collected {date}",{date})} summary={summary}
    depth={t(DEPTH_LABEL[depth])} area={area} parts={comps} photo={photo ? it.image_url ?? null : null}
    preview={p.preview} read={p.onOpen} enabled={ready} saved={saved.includes(it.id)} toggle={()=>toggleLater(it.id)}
    tools={tools} details={details} onShip={onShip} unread={!it.is_read} urgent={urgency.level==="act"}
    status={t(urgency.level==="act"?"Review now":urgency.level==="watch"?"Monitor":"For information")}/>;
  return <article data-idx={p.idx} data-current={p.focused} data-layout={p.layout}
    className={cn("news-entry group relative", it.is_read && "[&_h3]:font-medium [&_h3]:text-foreground/80")}>
    <div className="stream-byline">
      {!it.is_read && <span aria-label={t("Unread")} className="size-1.5 shrink-0 rounded-full" style={{background:ring}}/>}
      {fresh && <span className="font-semibold text-[var(--feed-new)]" title={t("Collected in the last 24 hours (old backlog items excluded)")}>{t("New")}</span>}
      <span className="font-medium text-foreground/90" title={c.source?.name??""}>{source}</span>
      <span aria-hidden>·</span>
      <span title={it.published_at ? new Date(it.published_at).toLocaleString(LOCALE[lang]) : t("Publication date not given; collected {date}", { date: new Date(c.date).toLocaleString(LOCALE[lang]) })}>{it.published_at ? date : t("collected {date}", { date })}</span>
      {p.also.length > 0 && <span title={t("Reports of the same story are listed as one")}>· {t("{n} articles", { n: p.also.length + 1 })}</span>}
    <div className="ml-auto" title={[t(URGENCY_HINT[urgency.level]), ...urgency.reasons.map((r) => `• ${t(r)}`)].join("\n")}>
      <span className="whitespace-nowrap text-[12px] font-semibold" style={{ color: sev }}>{t(urgency.level==="act"?"Review now":urgency.level==="watch"?"Monitor":"For information")}</span>
      </div>
    </div>

    <div className="stream-story">
      <div className="min-w-0 flex-1">
        <h3 className="font-semibold">
          <button type="button" onClick={p.onOpen} className="text-left after:absolute after:inset-0 after:content-[''] focus-visible:outline-2 focus-visible:outline-primary">{headText}</button>
        </h3>
        {!compact && summary && <p className="mt-1.5 line-clamp-2 max-w-[78ch] text-[15px] leading-relaxed text-foreground/80">{summary}</p>}
        {p.via.length > 0 && <p className="mt-1 text-xs text-teal">{t("matched via:")} {p.via.join(" · ")}</p>}
        {details}
        {p.note && <p className="mt-2 text-xs text-muted-foreground">{p.note}</p>}
      </div>
      {!compact && (photo || comps.length > 0) && <div className="stream-thumb">
        {photo ? <Thumb src={it.image_url} source={source} paper={paper} onBroken={() => setImgBroken(true)} />
          : <div className="h-full" title={t("Where on the ship: {parts}", { parts: comps.map(short).join(", ") })}><PartTile parts={comps} className="h-full w-full" /></div>}
      </div>}
    </div>

    <div className="stream-actions relative z-[1] flex flex-wrap items-center gap-x-4 text-[13px]">
          <button type="button" onClick={p.preview} className="inline-flex min-h-8 items-center gap-1.5 font-medium text-primary hover:underline"><Eye className="size-3.5"/>{t("Quick view")}</button>
          <button type="button" className="inline-flex min-h-9 items-center gap-1 text-muted-foreground aria-pressed:text-primary" disabled={!ready} aria-pressed={saved.includes(it.id)} onClick={()=>toggleLater(it.id)}>
            <Clock className="size-3.5"/>{saved.includes(it.id)?t("In reading list"):t("Read later")}</button>
          {onShip}
          <button type="button" className="min-h-9 font-medium text-primary" onClick={p.onOpen}>{t("Read more")} →</button>
          {tools}
    </div>
  </article>;
}

/** A read-only preview. It never requests an analysis or changes a read flag. */
function NewsPreview({c,related,close}:{c:FeedCard;related:FeedCard[];close:()=>void}) {
  const {t,lang}=useI18n();
  const headlineOf=useHeadline();
  const kind=kindOf(c);
  const claim=isUnverifiedClaim(c)||!!headline(c.item.title).claim;
  const depth=contentDepth(c.source);
  const {components,ready,saved,toggleLater}=useWatch();
  const impact=shipImpact(c.item,kind,c.ext?.validated,components,c.kev);
  const reason=impact.urgency;
  const parts=c.item.triage_criterion==="shore"||claim?[]:relatedComponents(c.ext?.validated).evidence;
  const gaps=c.gaps.filter(g=>parts.includes(g.component_id)&&!g.low_confidence&&!g.context_only&&g.review!=="reject"&&g.review!=="accept"&&(g.novelty==="NEW_TO_MODEL"||g.novelty==="NEW_FOR_COMPONENT"));
  const text=depth==="title"?"":cleanSnippet(c.item.ai_summary||c.item.summary);
  return <Sheet open onOpenChange={v=>{if(!v) close();}}>
    <SheetContent side="right" className="desk-drawer w-full overflow-y-auto overscroll-contain p-0 sm:max-w-[550px]">
      <SheetHeader className="border-b bg-muted/30 px-6 pb-5 pt-8 text-left">
        <SheetDescription className="mr-7 text-xs font-medium">
          {shortSource(c.source?.name)} · {new Date(c.date).toLocaleDateString(LOCALE[lang],{day:"numeric",month:"short",year:"numeric"})}
        </SheetDescription>
        <SheetTitle className="text-[22px] leading-tight tracking-tight">{headlineOf(c.item.title)}</SheetTitle>
        <div className="flex flex-wrap gap-2 pt-2 text-xs"><span className="rounded-full bg-primary/10 px-2.5 py-1 text-primary">{claim?t("Unverified claim"):isSectorTrend(c.item.title)?t("Sector trend"):t(NEWS_KIND_LABEL[kind])}</span>
          <span className="rounded-full border px-2.5 py-1">{t(DEPTH_LABEL[depth])}</span>
        </div>
      </SheetHeader>
      <div className="space-y-5 px-6 py-5 text-sm leading-relaxed">
        <section><h3 className="mb-1.5 text-base font-semibold">{t("What happened?")}</h3>
          <p className="text-foreground/85">{text||t(DEPTH_HINT[depth])}</p>
          {text&&<p className="mt-1 text-xs text-muted-foreground">{c.item.ai_summary?t("Summary"):t("Source summary")}</p>}
        </section>
        <section className="rounded-xl border bg-muted/30 p-4"><h3 className="font-semibold">{t("Why it matters")}</h3>
          <p className="mt-1 text-foreground/80">{claim?t("This is a third-party claim. Verify it with the organisation before taking action."):reason.reasons.map(x=>t(x)).join(" · ")}</p>
        </section>
        <section>
          <h3 className="mb-2 text-base font-semibold">{t("How could this affect my ship?")}</h3>
          {!parts.length ? <p className="text-muted-foreground">{t("No shipboard impact established")}</p> : <>
            {impact.systems.filter(s=>s.evidence).map(s=><p key={s.id} className="mb-1"><strong>{s.name}</strong>{s.role&&" · "+s.role}</p>)}
            {impact.scenario && impact.outcome && <div className="mt-3 rounded-xl bg-primary/5 p-3">
              <strong className="text-xs text-primary">{t("Possible scenario, not a reported outcome")}</strong>
              <p>{t(impact.outcome)}</p>
            </div>}
          </>}
        </section>
        {parts.length>0&&!!impact.checks.length&&<section className="border-l-2 border-primary pl-4"><h3 className="font-semibold">{t("What to check")}</h3>
          <ul className="ml-4 list-disc space-y-1 text-[13px]">{impact.checks.map(x=><li key={x}>{t(x)}</li>)}</ul>
          {impact.scenario&&<Link className="mt-2 inline-block text-xs font-medium text-primary" to="/scenarios" search={{s:impact.scenario}}>{t("Practise in a simulation")} →</Link>}
        </section>}
        {parts.length>0&&<section><h3 className="mb-2 font-semibold">{t("Reported systems")}</h3>
          <div className="flex flex-wrap gap-2">{parts.map(id=><Link className="rounded-lg border px-2.5 py-1.5 text-xs hover:text-primary" key={id} to="/component/$id" params={{id}}>{c.direct.find(d=>d.id===id)?.name??id}</Link>)}</div>
          {c.item.report_id&&<Link className="mt-3 inline-flex items-center gap-2 text-primary hover:underline" to="/architecture" search={{item:c.item.report_id}}><Ship className="size-4"/>{t("View on ship")}</Link>}
        </section>}
        <SourceTrail card={c} cards={[c,...related]}/>
        {!!gaps.length&&<section><h3 className="mb-1 font-semibold">{t("Model gaps for review")}</h3>
          {gaps.map((g,i)=><div key={i} className="border-b py-1.5 text-xs">{g.ttp.id} · {g.ttp.official_name??g.ttp.name} · {c.direct.find(d=>d.id===g.component_id)?.short??g.component_id}</div>)}
        </section>}
        {!!related.length&&<section><h3 className="font-semibold">{t("Related coverage")}</h3>
          <details className="my-2 rounded-xl border p-3"><summary className="cursor-pointer text-xs font-semibold text-primary">{t("Compare sources by date")}</summary>
            <ol className="mt-3 space-y-3 border-l pl-3">{[c,...related].sort((a,b)=>a.date.localeCompare(b.date)).map(m=><li key={m.item.id} className="text-xs leading-relaxed">
              <strong>{m.date.slice(0,10)} · {shortSource(m.source?.name)}</strong><p className="text-muted-foreground">{t(DEPTH_LABEL[contentDepth(m.source)])}</p>
              <a className="font-medium text-primary hover:underline" href={m.item.url} target="_blank" rel="noopener noreferrer">{headlineOf(m.item.title)} ↗</a>
              {contentDepth(m.source)!=="title"&&m.item.summary&&<p className="mt-1">{cleanSnippet(m.item.summary)}</p>}
            </li>)}</ol>
          </details>
          {related.map(m=><Link key={m.item.id} className="block border-b py-2 hover:text-primary" to="/news/$id" params={{id:m.item.id}}>{headlineOf(m.item.title)}<span className="block text-xs text-muted-foreground">{shortSource(m.source?.name)}</span></Link>)}
        </section>}
      </div>
      <div className="sticky bottom-0 flex flex-wrap gap-2 border-t bg-background px-4 py-3">
        {c.item.report_id&&<Button size="sm" asChild><Link to="/news/$id" search={{view:"analysis"}} params={{id:c.item.id}}>{t("Full analysis")}</Link></Button>}
        <Button size="sm" variant="outline" asChild><Link to="/news/$id" params={{id:c.item.id}}>{t("Read more")}</Link></Button>
        <Button size="sm" variant="outline" disabled={!ready} aria-pressed={saved.includes(c.item.id)} onClick={()=>toggleLater(c.item.id)}><Clock/>{saved.includes(c.item.id)?t("In reading list"):t("Read later")}</Button>
        <Button size="sm" asChild variant="outline"><a href={c.item.url} target="_blank" rel="noopener noreferrer">{t("Open the original")}<ExternalLink className="size-4"/></a></Button>
      </div>
    </SheetContent>
  </Sheet>;
}
