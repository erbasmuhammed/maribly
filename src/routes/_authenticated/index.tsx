import { paperExamples, paperKey } from "@/lib/paperExamples";
import { reviewerKey } from "@/lib/reviewSession";
import { TrainingShelf } from "@/components/TrainingShelf";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { isScenarioKind, pickScenario, scenarioArticleInput } from "@/lib/scenario";
import { DailyDesk } from "@/components/Watch";
import { memoBySnapshot } from "@/lib/memo";
import { briefingItem, inWindow } from "@/lib/briefScope";
import { weekWindow } from "@/lib/weekly";
import { isPaperSource } from "@/lib/feedViews";
import { Headline } from "@/components/Headline";
import { Suspense, useEffect, useMemo, useState, type ComponentType } from "react";
import { MapPinned, Anchor, CalendarDays, Clapperboard, ArrowRight, Rss, Ship } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { canExport, accessMode } from "@/lib/accessMode";
import { readHome, rememberHome, type HomeHeadline } from "@/lib/homePreview";
import { recentReaderRows } from "@/lib/feedData";
import { useFeed, recentCards, type FeedCard } from "@/lib/useFeed";
import { relatedComponents } from "@/lib/newsKind";
import { summarizeGaps } from "@/lib/gapSummary";
import { shortSource } from "@/lib/plain";
import { threatComponents } from "@/lib/analysis";
import { lazyChunk } from "@/lib/lazyChunk";
import { VesselPlan } from "@/components/ship/VesselPlan";
import type { DashNode, ShipFrame } from "@/components/ship/DashShip";
const DashShip = lazyChunk(() => import("@/components/ship/DashShip"));
import { Skeleton } from "@/components/Flag";
import { cn } from "@/lib/utils";
import { LOCALE, useI18n } from "@/lib/i18n";
import { isNewItem } from "@/lib/feed";
import { threatensShip } from "@/lib/shipThreat";
import { readCachedStats, writeCachedStats } from "@/lib/welcomeStats";

/** Welcome screen: what changed since you last looked, and a way into every part of the workspace. */
export const Route = createFileRoute("/_authenticated/")({
  head: () => ({ meta: [{ title: "Welcome — Maribly" }, { name: "description", content: "Maritime threat intelligence mapped to the ship: today's news, ship parts in focus and every workspace section." }] }),
  component: Welcome,
});

type Tile = { to: string; search?: Record<string, string>; label: string; text: string; icon: ComponentType<{ className?: string; strokeWidth?: number }>; tone: string; count?: string | undefined };

function useMedia(q: string) {
  const [m, setM] = useState(false);
  useEffect(() => { const mq = matchMedia(q); setM(mq.matches); const f = () => setM(mq.matches); mq.addEventListener("change", f); return () => mq.removeEventListener("change", f); }, [q]);
  return m;
}
// Wide screens: the ship on the right two thirds, the text over a dark scrim on the left. Phones: the ship above the text.
const WIDE_FRAME: ShipFrame = { w: 0.53, h: 0.81, shift: 0.207, lift: -0.035 }, NARROW_FRAME: ShipFrame = { w: 0.94, h: 0.79, shift: 0, lift: -0.06 };

const greeting = (h: number) => (h < 5 ? "Good night" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening");
const firstName = (email: string) => {
  const w = (email.split("@")[0] ?? "").split(/[._\-+0-9]+/).find((x) => x.length > 1);
  return w ? w[0]!.toUpperCase() + w.slice(1).toLowerCase() : "";
};

const briefingStories = memoBySnapshot((cards: FeedCard[]) => cards.filter(briefingItem));

function latestOnShip(relevant: FeedCard[]) {
  return relevant.filter(threatensShip)
    .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);
}

function Welcome() {
  const { cards, sources, findings, components, loading, readerLoading, analysisLoading, error } = useFeed();
  const { t, lang } = useI18n();
  const loc = LOCALE[lang];
  // This route is client-only and has already verified the account, MFA and role.
  const { user: account } = Route.useRouteContext();
  const user = account.id === "reviewer" ? "" : account.id;
  const name = "email" in account && typeof account.email === "string" ? firstName(account.email) : "";
  const [now] = useState(() => new Date());
  const scope = user ? accessMode() + ":" + user : "";
  const previous = useMemo(() => readHome(scope), [scope]);
  const cached = useMemo(() => user ? readCachedStats(scope) : null, [scope, user]);
  const windowQuery = useQuery({
    queryKey: ["reader-window", user], queryFn: recentReaderRows,
    enabled: canExport() && loading && !previous?.latest.length,
    staleTime: 60_000, retry: false,
  });
  const early = useMemo(() => {
    if (!loading || !canExport() || previous?.latest.length || !windowQuery.data ||
        !sources.length || !components.length) return [];
    const { items, recent } = windowQuery.data;
    const available = recentCards(items, sources, recent, components);
    return latestOnShip(available.filter(c => c.source && briefingItem(c)));
  }, [loading, previous, windowQuery.data, sources, components]);

  const stats = useMemo(() => {
    const window = weekWindow(Date.now());
    // Same rule as the News feed: analysed and tied to a ship part by security evidence.
    const relevant = briefingStories(cards);
    const week = relevant.filter(c => inWindow(c.date, window));
    const today = relevant.filter((c) => isNewItem(c.item));
    const parts = new Set<string>();
    for (const c of week) if (threatensShip(c)) relatedComponents(c.ext?.validated).evidence.forEach((id) => parts.add(id));
    const papers = relevant.filter((c) => isPaperSource(c.source)).length;
    const thisWeek = week.length;
    const latest = latestOnShip(relevant);
    return { weekCards: week, today: today.length, total: relevant.length, week: thisWeek, parts: parts.size, gaps: summarizeGaps(findings).total, papers, latest };
  }, [cards, findings]);
  // Only the complete feed may update counts. A partial window is for headlines alone.
  const headlines = useMemo(() => {
    const labels = new Map(components.map(c => [c.id, c.short_name || c.name]));
    return (loading ? early : stats.latest).map((c, i): HomeHeadline => {
      const related = relatedComponents(c.ext?.validated);
      const scenario = i === 0 && c.ext
        ? pickScenario(scenarioArticleInput(c.item, related, c.ext.validated))?.kind ?? null
        : null;
      return {
        id: c.item.id, date: c.date, title: c.item.title, source: shortSource(c.source?.name),
        criterion: c.item.triage_criterion ?? "", scenario,
        parts: related.evidence.slice(0, 3).map(id => labels.get(id) || id),
      };
    });
  }, [components, early, loading, stats.latest]);
  type Shown = { v: number; stale: boolean } | undefined;
  const pick = (ready: boolean, fresh: number, early: number | undefined, last: number | undefined): Shown =>
    ready ? { v: fresh, stale: false } : early !== undefined ? { v: early, stale: false } : last !== undefined ? { v: last, stale: true } : undefined;
  const shown = {
    today: pick(!loading && !error, stats.today, undefined, cached?.today),
    total: pick(!loading && !error, stats.total, undefined, cached?.total),
    parts: pick(!loading && !error, stats.parts, undefined, cached?.parts),
    gaps: pick(!loading && !analysisLoading, stats.gaps, undefined, cached?.gaps),
    papers: pick(!loading && !error, stats.papers, undefined, cached?.papers),
  };
  useEffect(() => {
    if (!scope || loading || analysisLoading || error) return;
    writeCachedStats(scope, { today: stats.today, total: stats.total, parts: stats.parts, gaps: stats.gaps, papers: stats.papers });
    rememberHome(scope, { latest: headlines, week: stats.week, parts: stats.parts, gaps: stats.gaps });
  }, [scope, loading, analysisLoading, stats, headlines, error]);
  // Ship parts lit by this week's analysed news (same rule as the Overview ship).
  const dashNodes = useMemo<DashNode[]>(() => {
    const cnt = new Map<string, number>();
    for (const c of stats.weekCards) {
      if (!threatensShip(c) || !c.ext) continue;
      const threat = threatComponents(c.ext.validated);
      for (const d of c.direct) if (d.confidence >= 0.6 && threat.has(d.id)) cnt.set(d.id, (cnt.get(d.id) ?? 0) + 1);
    }
    return components.map((c) => ({ id: c.id, name: c.name, items7d: cnt.get(c.id) ?? 0, openGaps: 0 }));
  }, [stats.weekCards, components]);
  const navigate = useNavigate();
  const wide = useMedia("(min-width: 1024px)");
  const reduced = useMedia("(prefers-reduced-motion: reduce)");
  const [layers, setLayers] = useState(false);
  const [webgl, setWebgl] = useState(false);
  useEffect(() => {
    // Let the greeting and primary actions paint before starting the GPU work.
    const start = () => {
      try {
        const canvas = document.createElement("canvas");
        setWebgl(!!(canvas.getContext("webgl2") || canvas.getContext("webgl")));
      } catch { setWebgl(false); }
    };
    if (!window.requestIdleCallback) {
      const timer = window.setTimeout(start, 0);
      return () => window.clearTimeout(timer);
    }
    const job = window.requestIdleCallback(start, { timeout: 350 });
    return () => window.cancelIdleCallback(job);
  }, []);
  const ready = !loading && !readerLoading && !error && components.length > 0;
  const snapshot = !ready && !error ? previous : null;
  const latest = error ? [] : snapshot?.latest.length ? snapshot.latest : headlines;
  const lit = snapshot?.parts ?? stats.parts;
  // Share the existing story cache with News. Avoid running its grouping pass on the first click.
  useEffect(() => {
    if (!ready || analysisLoading || !window.requestIdleCallback) return;
    let active = true;
    const job = window.requestIdleCallback(() => {
      void import("@/lib/storyCards").then(({ storyIndex }) => {
        if (active) storyIndex(cards);
      }).catch(() => { /* An optional preload must never interrupt reading. */ });
    });
    return () => { active = false; window.cancelIdleCallback(job); };
  }, [ready, analysisLoading, cards]);
  const lead = latest[0];
  const reviewing=Boolean(reviewerKey());
  // Keep the action matched to the currently visible headline during refresh.
  const example = lead?.scenario && isScenarioKind(lead.scenario) ? lead.scenario : null;
  const weekStats = ([
    [t("News this week"), snapshot?.week ?? stats.week],
    [t("Ship parts this week"), lit],
    [t("Research papers"), stats.papers],
  ] as const).filter(([, v]) => v > 0);

  const tiles: Tile[] = [
    { to: "/feed", label: t("News"), text: t("Today's maritime and ship-technology security news, mapped to the ship."), icon: Rss, tone: "oklch(0.72 0.11 225)", count: shown.today && shown.today.v > 0 ? t("{n} new today", { n: shown.today.v }) : undefined },
    { to: "/architecture", label: t("Ship in 3D"), text: t("The 34-component reference ship. Replay any news item on it."), icon: Ship, tone: "oklch(0.74 0.1 195)", count: shown.parts && shown.parts.v > 0 ? t("{n} parts in focus", { n: shown.parts.v }) : undefined },
    { to: "/scenarios", label: t("Scenario library"), text: t("Explore hypothetical attack mechanisms"), icon: Clapperboard, tone: "oklch(0.76 0.1 290)" },
    { to:"/map", label:t("Incident map"), text:t("Browse reports by sea area and compare periods."), icon:MapPinned, tone:"oklch(0.75 0.13 68)" },
    { to:"/vessel", label:t("My ship"), text:t("Match your equipment to the news."), icon:Anchor, tone:"oklch(0.7 0.12 160)" },
    { to:"/weekly", label:t("Briefings"), text:t("Review the week’s reports and the systems they concern."), icon:CalendarDays, tone:"oklch(0.72 0.12 245)" },
  ];

  return (
    <div className="page-wide space-y-6 pb-6">
      {reviewing && <section className="rounded-2xl border border-primary/30 bg-card p-4" aria-labelledby="paper-examples">
        <div className="flex items-center justify-between gap-2"><h2 id="paper-examples" className="font-semibold">{t("Examples from the paper")}</h2><span className="text-xs text-muted-foreground">{t("Read-only")}</span></div>
        <p className="my-2 text-sm text-muted-foreground">{t("Open a report, choose Full analysis, then View on ship. Software S1 contains the fixed inputs for the numerical results.")}</p>
        <div className="grid gap-3 md:grid-cols-2">{paperExamples.map((example)=>{
          const card=cards.find(c=>paperKey(c.item)===example.key);
          return card ? <Link key={example.key} to="/news/$id" params={{id:card.item.id}} className="rounded-xl border bg-background/50 px-4 py-3 hover:border-primary focus-visible:ring-2">
            <span className="block text-xs text-muted-foreground">{example.source}</span>
            <strong className="text-primary">{example.label} →</strong>
            <span className="block text-xs tabular-nums">{example.path}</span></Link>
            : <p key={example.key} className="rounded-xl border p-3 text-sm">{example.label} · {loading||readerLoading?t("Loading"):t("See Software S1 → docs/use-cases")}</p>;
        })}</div>
      </section>}
      {/* Hero: this week's ship. The parts named in security news light up one after another when the page opens. */}
      <section className="relative isolate flex flex-col overflow-hidden rounded-2xl border border-white/10 text-white shadow-card lg:block lg:min-h-[428px]"
        style={{ background: "linear-gradient(to bottom, #061520, #0f2f45 55%, #0d2a3d)" }}>
        <div className="relative h-[224px] sm:h-[300px] lg:absolute lg:inset-0 lg:h-auto">
          {webgl ? <Suspense fallback={<VesselPlan />}><DashShip nodes={dashNodes} layers={layers} dark reducedMotion={reduced} palette="night" intro frame={wide ? WIDE_FRAME : NARROW_FRAME}
            onOpen={(id) => void navigate({ to: "/component/$id", params: { id } })} /></Suspense>
            : <VesselPlan />}
        </div>
        {webgl && <div role="group" aria-label={t("Ship display")} className="absolute right-3 top-3 z-10 inline-flex items-center gap-0.5 rounded-xl border border-white/15 bg-[#061723]/80 p-1 text-[12px] text-white/85 shadow-sm backdrop-blur-md lg:right-5 lg:top-5">
          {([false, true] as const).map(v => <button key={String(v)} type="button" aria-pressed={layers===v} onClick={() => setLayers(v)} className="rounded-lg px-3 py-1.5 font-medium transition-colors hover:bg-white/10 aria-pressed:bg-[#a1e2f2] aria-pressed:text-[#0d283a]">{v ? t("System layers") : t("Vessel")}</button>)}
        </div>}
        <div aria-hidden className="pointer-events-none absolute inset-y-0 left-0 hidden w-[62%] bg-gradient-to-r from-[#061520] via-[#061520]/80 to-transparent lg:block" />
        <div className="pointer-events-none relative z-10 flex flex-col px-5 pb-6 lg:max-w-[46%] lg:min-h-[428px] lg:justify-center lg:px-8 lg:py-7">
          {now && <p className="text-[11px] font-medium uppercase tracking-[.13em] text-cyan-100/85">{now.toLocaleDateString(loc, { weekday: "long", day: "numeric", month: "long" })}</p>}
          <h2 className="mt-2 text-[30px] font-semibold leading-[1.08] tracking-[-0.028em] sm:text-[36px] xl:text-[40px]" style={{ fontStretch: "92%" }}>
            {now ? t(greeting(now.getHours())) : t("Welcome")}{name ? `, ${name}` : ""}.
          </h2>
          <p className="mt-3 text-[14px] leading-relaxed text-white/80 md:text-[15px]">
            {!ready && !snapshot ? t("Security news, advisories and research, each tied to the part of the autonomous ship it concerns, with the evidence behind it.")
              : lit === 1 ? t("This week 1 ship part was named in security news.")
              : lit > 1 ? t("This week {n} ship parts were named in security news.", { n: lit })
              : t("No ship part was named in security news this week.")}
          </p>
          {lead && <Link aria-busy={!ready} preload={ready ? "viewport" : "intent"} to="/news/$id" params={{ id: lead.id }} className="group pointer-events-auto mt-4 block rounded-xl border border-white/12 bg-white/[0.06] p-3.5 backdrop-blur-md ease-ui hover:border-white/25 hover:bg-white/[0.1]">
            <span className="text-[11.5px] text-white/75">{t("Latest on the ship")} · {lead.source} · {new Date(lead.date).toLocaleDateString(loc, { day: "numeric", month: "short" })}</span>
            <span className="mt-1 line-clamp-2 block text-[14.5px] font-medium leading-snug"><Headline title={lead.title} /></span>
            <span className="mt-2 flex flex-wrap items-center gap-1.5 text-[11.5px]">
              {lead.parts.map((id) => <span key={id} className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2 py-0.5 text-white/85"><span className="h-1.5 w-1.5 rounded-full bg-[#8fd3f5]" />{id}</span>)}
              <ArrowRight className="ml-auto h-4 w-4 text-white/50 ease-ui group-hover:translate-x-0.5 group-hover:text-white" />
            </span>
          </Link>}
          <div className="pointer-events-auto mt-5 flex flex-wrap gap-2">
            <Link to="/feed" preload={ready ? "viewport" : "intent"} className="inline-flex items-center gap-2 rounded-full bg-white px-3.5 py-2 text-[13.5px] md:px-4 font-medium text-[oklch(0.25_0.05_240)] ease-ui hover:bg-white/90">{stats.today ? t("Read today's news") : t("Browse latest news")} <ArrowRight className="h-4 w-4" /></Link>
            <Link to="/architecture" search={lead?{item:lead.id}:{}} className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/5 px-3.5 py-2 text-[13.5px] md:px-4 font-medium text-white backdrop-blur-sm ease-ui hover:bg-white/10"><Ship className="h-4 w-4" />{t("Open the ship")}</Link>
                {example&&<Link to="/scenarios" search={{s:example}} className="inline-flex items-center gap-2 rounded-full bg-cyan-200 px-4 py-2 text-[13px] font-semibold text-slate-950 transition hover:bg-cyan-100">{t("Try scenario")} <ArrowRight size={14}/></Link>}
          </div>
          {(ready || snapshot) && weekStats.length > 0 && <dl aria-busy={!ready || analysisLoading} className="mt-5 grid grid-cols-3 gap-3 border-t border-white/15 pt-4 aria-busy:opacity-70">
            {weekStats.map(([l, v]) => <div key={l} className="flex flex-col-reverse"><dt className="text-[11px] leading-tight text-white/75 md:text-[11.5px]">{l}</dt><dd className="text-[22px] font-semibold tabular-nums leading-tight">{v.toLocaleString(loc)}</dd></div>)}
          </dl>}
        </div>
      </section>

      <DailyDesk />
      <div className="flex flex-wrap gap-2"><TrainingShelf home/><Link to="/priorities" className="lab-button">{t("Review queue")} →</Link><Link to="/gaps" className="lab-button">{t("Inspect unmatched techniques")} →</Link></div>
      {/* Sections */}
      <section aria-labelledby="sections" className="space-y-3">
        <div className="flex items-baseline justify-between"><h3 id="sections" className="text-[17px] font-semibold tracking-tight">{t("Workspace")}</h3></div>
        <ul className="grid gap-3 sm:grid-cols-3">
          {tiles.map((x) => (
            <li key={x.label}>
              <Link to={x.to} preload={ready && x.to === "/scenarios" ? "viewport" : "intent"} search={x.search as never} className="group relative flex h-full flex-col gap-3 overflow-hidden rounded-xl border bg-card p-4 shadow-card ease-ui hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-lg md:p-5">
                <span aria-hidden className="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full opacity-[0.12] blur-2xl transition-opacity group-hover:opacity-25" style={{ background: x.tone }} />
                <span className="grid h-10 w-10 place-items-center rounded-xl" style={{ background: `color-mix(in oklch, ${x.tone} 18%, transparent)`, color: x.tone }}><x.icon className="h-5 w-5" strokeWidth={1.8} /></span>
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 text-[16px] font-semibold tracking-[-0.01em]">{x.label}<ArrowRight className="h-3.5 w-3.5 -translate-x-1 opacity-0 transition-all group-hover:translate-x-0 group-hover:opacity-100" /></span>
                  <span className="mt-1 line-clamp-3 block text-[13.5px] leading-relaxed text-muted-foreground">{x.text}</span>
                </span>
                {x.count !== undefined && <span className="mt-auto inline-flex w-fit rounded-full border px-2 py-0.5 text-[11px] font-medium tabular-nums text-foreground/80">{x.count}</span>}
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {/* Latest */}
      <section aria-labelledby="latest" className="space-y-3">
        <div className="flex items-baseline justify-between"><h3 id="latest" className="text-[15px] font-semibold">{t("Latest on the ship")}</h3><Link to="/feed" className="text-xs text-primary hover:underline">{t("All news")}</Link></div>
        {error ? <p role="alert" className="text-sm text-destructive">{error.message}</p> : !ready && !latest.length ? <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-16 rounded-2xl" />)}</div>
          : !latest.length ? <p className="rounded-2xl border border-dashed p-5 text-sm text-muted-foreground">{t("No analysed item is linked to a ship component yet.")}</p>
          : <ul className="divide-y overflow-hidden rounded-2xl border bg-card shadow-card">
              {latest.map((c) => {
                const ev = c.parts;
                return (
                  <li key={c.id}>
                    <Link to="/news/$id" params={{ id: c.id }} className="flex items-start gap-3 p-4 ease-ui hover:bg-muted/40">
                      <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", c.criterion === "technology" ? "bg-[#7cc4e8]" : c.criterion === "shore" ? "bg-[#c9a36b]" : "bg-[#f08a4b]")} aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className="line-clamp-2 text-[14px] font-medium leading-snug"><Headline title={c.title} /></span>
                        <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-muted-foreground">
                          <span>{c.source}</span><span aria-hidden>·</span><span>{new Date(c.date).toLocaleDateString(loc, { day: "numeric", month: "short" })}</span>
                          {ev.slice(0, 3).map((id) => <span key={id} className="rounded-full border px-1.5 py-px text-[11px] text-foreground/75">{id}</span>)}
                        </span>
                      </span>
                      <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-muted-foreground" />
                    </Link>
                  </li>
                );
              })}
            </ul>}
      </section>
    </div>
  );
}
