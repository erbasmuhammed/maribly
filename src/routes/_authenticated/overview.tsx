import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ChevronDown, Info, Box } from "lucide-react";
import { shortName, useFeed } from "@/lib/useFeed";
import { computePriorities, useDecisionData } from "@/lib/decision";
import { threatComponents } from "@/lib/analysis";
import { fetchPause, fetchQueueHealth, fetchScheduleHealth } from "@/lib/feedData";
import { useRole } from "@/lib/useRole";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import type { DashNode } from "@/components/ship/DashShip";
const DashShip = lazyChunk(() => import("@/components/ship/DashShip"));
import { ClipboardCheck, Database, FileText, Bug, ScanSearch, ShieldAlert, ArrowRight } from "lucide-react";
import { fetchEdges, fetchComponents, fetchExtractions, fetchKbSync, fetchReportsLite, fetchReviews, latestByReport, pendingReviews } from "@/lib/data";
import { Badge, EmptyState, Section, Skeleton } from "@/components/Flag";
import { Button } from "@/components/ui/button";
import { PriorityWidget } from "@/components/PriorityWidget";
import { ColorLegend } from "@/components/ColorLegend";
import { useIsDark } from "@/lib/useIsDark";
import { collectGapFindings, summarizeGaps } from "@/lib/gapSummary";
import { useNovelty } from "@/lib/useNovelty";
import { FeedDigest } from "@/components/FeedDigest";
import { itemSummary } from "@/lib/plain";
import { useT } from "@/lib/i18n";
import { briefingItem,briefingWindow,relevantReportIds } from "@/lib/briefScope";
import {weekWindow} from "@/lib/weekly";
import { threatensShip } from "@/lib/shipThreat";
import { isNewItem } from "@/lib/feed";
import { lazyChunk } from "@/lib/lazyChunk";



export const Route = createFileRoute("/_authenticated/overview")({
  head: () => ({
    meta: [
      { title: "Overview — Maribly" },
      { name: "description", content: "This week at a glance: news on the ship, attack techniques and the most affected parts." },
      { property: "og:title", content: "Overview — Maribly" },
      { property: "og:description", content: "This week at a glance: news on the ship, attack techniques and the most affected parts." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Dashboard,
});

function Tile({ label, value, sub, loading }: { icon?: unknown; label: string; value: string | number; sub?: string | undefined; loading?: boolean }) {
  return (
    <div className="rounded-md border p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      {loading ? <Skeleton className="mt-2 h-6 w-12" /> : <div className="mt-1 text-lg font-semibold tabular-nums">{value}</div>}
      {sub && !loading && <div className="mt-0.5 truncate text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}

function queueTime(iso: string) {
  return new Date(iso).toLocaleString(undefined,{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"});
}

function Kpi({ to, label, value, sub, loading, dot }: { to: string; label: string; value: string | number; sub?: React.ReactNode; loading?: boolean; dot?: string | undefined }) {
  return (
    <Link to={to} className="card-surface group block px-5 py-4 ease-ui hover:border-primary/35">
      <div className="flex items-center gap-2 text-[12.5px] text-muted-foreground">{dot && <span className={`h-2 w-2 rounded-full ${dot}`} />}{label}</div>
      {loading ? <Skeleton className="mt-2 h-8 w-16" /> : <div className="mt-1.5 text-[28px] font-semibold leading-none tabular-nums tracking-[-0.03em]" style={{ fontStretch: "90%" }}>{value}</div>}
      <div className="mt-2 min-h-4 text-pretty break-words text-xs text-muted-foreground group-hover:text-foreground/70">{loading ? <Skeleton className="h-3 w-28" /> : sub}</div>
    </Link>
  );
}

function More({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details className="group card-surface overflow-hidden">
      <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-medium ease-ui hover:bg-muted/40">{title}<ChevronDown className="h-4 w-4 text-muted-foreground transition-transform duration-200 group-open:rotate-180" /></summary>
      <div className="border-t">{children}</div>
    </details>
  );
}

function InfoTip({ children }: { children: React.ReactNode }) {
  return <Tooltip><TooltipTrigger asChild><button aria-label="More information" className="text-muted-foreground hover:text-foreground"><Info className="h-3.5 w-3.5" /></button></TooltipTrigger><TooltipContent className="max-w-xs text-xs">{children}</TooltipContent></Tooltip>;
}

function useReducedMotion() {
  const [r, setR] = useState(false);
  useEffect(() => { const m = matchMedia("(prefers-reduced-motion: reduce)"); setR(m.matches); const f = () => setR(m.matches); m.addEventListener("change", f); return () => m.removeEventListener("change", f); }, []);
  return r;
}

function Dashboard() {
  const t = useT();
  const reports = useQuery({ queryKey: ["reports"], queryFn: fetchReportsLite });
  const ex = useQuery({ queryKey: ["extractions"], queryFn: fetchExtractions });
  const rv = useQuery({ queryKey: ["reviews"], queryFn: fetchReviews });
  const comps = useQuery({ queryKey: ["components"], queryFn: fetchComponents });
  const kb = useQuery({ queryKey: ["kb_sync"], queryFn: fetchKbSync });
  const loading = reports.isLoading || ex.isLoading;
  const nov = useNovelty();
  const gapFindings = useMemo(() => nov ? collectGapFindings(ex.data ?? [], reports.data ?? [], rv.data ?? [], nov) : [], [nov, ex.data, reports.data, rv.data]);
  const gapSummary = useMemo(() => summarizeGaps(gapFindings), [gapFindings]);

  const stats = useMemo(() => {
    const included = new Set((reports.data ?? []).map((r) => r.id));
    const latest = [...latestByReport(ex.data ?? []).values()].filter((e) => included.has(e.report_id));
    const ttps = latest.reduce((n, e) => n + e.validated.ttps.length, 0);
    const cves = latest.reduce((n, e) => n + e.validated.cves.length, 0);
    const pending = latest.reduce((n, e) => n + pendingReviews(e, rv.data ?? []).pending, 0);
    const hit = new Map<string, { direct: number; downstream: number }>();
    for (const e of latest) {
       const threat = threatComponents(e.validated);
       for (const d of e.validated.direct_components.filter((d) => d.confidence >= 0.6 && threat.has(d.component_id))) { const h = hit.get(d.component_id) ?? { direct: 0, downstream: 0 }; h.direct++; hit.set(d.component_id, h); }
    }
    const ranked = [...hit.entries()].sort((a, b) => b[1].direct * 2 + b[1].downstream - (a[1].direct * 2 + a[1].downstream)).slice(0, 8);
    return { analysed: latest.length, ttps, cves, pending, ranked, latest: latestByReport(ex.data ?? []) };
  }, [ex.data, rv.data, reports.data]);
  const feed = useFeed();
  const visibleReports = reports.data ?? [];
  const relevant = useMemo(() => {
    const ids = relevantReportIds(feed.cards);
    return (reports.data ?? []).filter(r => ids.has(r.id));
  }, [feed.cards, reports.data]);
  const name = (id: string) => comps.data?.find((c) => c.id === id)?.name ?? id;
  const navigate = useNavigate();
  const dark = useIsDark();
  const reduced = useReducedMotion();
  const [mounted, setMounted] = useState(false); const [webgl, setWebgl] = useState(false);
  useEffect(() => { setMounted(true); try { const c = document.createElement("canvas"); setWebgl(!!(c.getContext("webgl2") || c.getContext("webgl"))); } catch { setWebgl(false); } }, []);
  const { isOwner } = useRole();
  const queue = useQuery({ enabled: isOwner, queryKey: ["queue_health"], queryFn: fetchQueueHealth, refetchInterval: 5 * 60_000 });
  const sched = useQuery({ enabled: isOwner, queryKey: ["schedule_health"], queryFn: fetchScheduleHealth, refetchInterval: 5 * 60_000 });
  const delayed = !!queue.data?.overdue || !!(queue.data?.waiting && (!queue.data.last || Date.now() - Date.parse(queue.data.last) > 86400e3));
  const aiPaused = !!useQuery({ enabled: isOwner, queryKey: ["feed_pause"], queryFn: fetchPause }).data;
  const dd = useDecisionData();
  const pr = useMemo(() => dd.data && computePriorities(dd.data, { window: 30, downstream: false, impact: "combined" }), [dd.data]);
  const actNow = useMemo(() => (pr?.rows ?? []).filter((r) => r.quadrant === "Act now"), [pr]);
  const kpi = useMemo(() => {
    const day = feed.cards.filter((c) => c.item.status !== "duplicate" && isNewItem(c.item));
    return { all24: day.length, rel24: day.filter(briefingItem).length };
  }, [feed.cards]);
  const dashNodes = useMemo<DashNode[]>(() => {
    const cnt = new Map<string, number>();
    for (const c of briefingWindow(feed.cards,weekWindow(Date.now()))) {
      if (!threatensShip(c) || !c.ext) continue;
      const threat = threatComponents(c.ext.validated);
      for (const d of c.direct) if (d.confidence >= 0.6 && threat.has(d.id)) cnt.set(d.id, (cnt.get(d.id) ?? 0) + 1);
    }
    const gaps = new Map((pr?.rows ?? []).map((r) => [r.c.id, r.openGaps]));
    return (comps.data ?? []).map((c) => ({ id: c.id, name: c.name, items7d: cnt.get(c.id) ?? 0, openGaps: gaps.get(c.id) ?? 0 }));
  }, [feed.cards, comps.data, pr]);
  const attention = useMemo(() => {
    const seen = new Set<string>(); const out: { key: string; kind: string; tone: "mismatch" | "direct"; label: string; to: string; params?: Record<string, string> }[] = [];
    for (const f of [...gapFindings].sort((a, b) => Date.parse(b.report.created_at) - Date.parse(a.report.created_at))) {
      if (f.low_confidence || f.context_only || f.review === "accept" || f.review === "reject" || !["NEW_FOR_COMPONENT", "NEW_TO_MODEL"].includes(f.novelty)) continue;
      const k = `${f.component_id}|${f.ttp.id}`; if (seen.has(k)) continue; seen.add(k);
      out.push({ key: k, kind: "New model gap", tone: "mismatch", label: `${f.ttp.official_name ?? f.ttp.name ?? f.ttp.id} · ${f.ttp.id} — ${name(f.component_id)} · ${f.component_id}`, to: "/gaps" });
      if (out.length >= 3) break;
    }
    for (const r of actNow) { if (out.length >= 5) break; out.push({ key: r.c.id, kind: "Act now", tone: "direct", label: `${r.c.name} · ${r.c.id}`, to: "/component/$id", params: { id: r.c.id } }); }
    return out.slice(0, 5);
  }, [gapFindings, actNow, comps.data]);

  const lastSync = kb.data?.length ? kb.data.map((k) => k.synced_at).sort().at(-1) : null;
  const maxScore = Math.max(1, ...stats.ranked.map(([, h]) => h.direct * 2 + h.downstream));

  return (
    <TooltipProvider delayDuration={200}>
    <div className="page-wide space-y-6">
      {!feed.loading&&!feed.error&&pr&&<div className="desk-overview-links">
        <Link to="/weekly" className="font-semibold hover:text-primary">{t("Seven-day briefing · {n} articles",{n:briefingWindow(feed.cards,weekWindow(Date.now())).length})} →</Link>
        <Link to="/priorities" className="text-primary">{t("30-day priority review · {n} systems in the highest quadrant",{n:actNow.length})} →</Link>
      </div>}
      <section className="relative h-[clamp(265px,calc(var(--vh)*42),410px)] overflow-hidden rounded-2xl border border-border/60 shadow-card md:h-[540px]">
        <div className="absolute inset-0" data-dashboard-ship>
        {mounted && webgl ? <Suspense fallback={<Skeleton className="absolute inset-0 rounded-none" />}><DashShip nodes={dashNodes} dark={dark} reducedMotion={reduced} onOpen={(id) => navigate({ to: "/component/$id", params: { id } })} /></Suspense>
          : <Skeleton className="absolute inset-0 rounded-none" />}
        </div>
        <div className="desk-overview-caption pointer-events-none absolute left-6 top-5 max-w-md md:left-8 md:top-7">
          <h2 className="text-[26px] font-semibold leading-tight tracking-[-0.025em] md:text-[32px]" style={{ fontStretch: "92%" }}>{t("Your ship this week")}</h2>
          <p className="mt-1.5 text-sm text-foreground/70">Components lit by threat intelligence in the last 7 days. Select one to see what touched it.</p>
        </div>
        <Button asChild size="sm" variant="secondary" className="absolute bottom-5 left-6 bg-background/85 backdrop-blur-sm md:left-8"><Link to="/architecture"><Box className="h-4 w-4" />{t("Open full 3D view")}</Link></Button>
        <div className="desk-overview-key absolute bottom-5 right-6 flex items-center gap-2 rounded-full bg-background/85 px-3 py-1.5 text-xs text-muted-foreground backdrop-blur-sm md:right-8"><span className="h-2 w-2 rounded-full bg-muted-foreground/40" />{t("Quiet")}<span className="ml-2 h-2.5 w-2.5 rounded-full bg-primary" />{t("Threat activity")}</div>
      </section>

      <div className={isOwner ? "grid grid-cols-2 gap-4 lg:grid-cols-4" : "grid grid-cols-1 gap-4 sm:grid-cols-3"}>
        <Kpi to="/feed" label={t("News in 24 h")} value={kpi.rel24} sub={t("{n} collected before filtering",{n:kpi.all24})} loading={feed.loading} />
        <Kpi to="/gaps" label="Model comparison" value={gapSummary.total} sub={`${gapSummary.newToModel} new threats · ${gapSummary.newForComponent} new for a part`} loading={loading || !nov} />
        <Kpi to="/priorities" label={t("Review first · 30 days")} value={actNow.length} sub={actNow.slice(0, 3).map((r) => r.c.short_name || shortName(r.c.name)).join(" · ") || "none"} loading={!pr} />
        {isOwner && <Kpi to="/sources" label="Pipeline health"
          value={aiPaused ? "AI paused" : sched.error || queue.error ? "Unavailable" : !sched.data || !queue.data ? "…" :
            !sched.data.configured || sched.data.attention || sched.data.stale ? "Check" : delayed ? "Backlog" : sched.data.failingSources.length ? "Degraded" : "Healthy"}
          sub={queue.data && <span className="grid gap-1">
            <span>{t("Awaiting analysis")} {queue.data.waiting} · {t("Over 7 days")} {queue.data.overdue}</span>
            {queue.data.oldest && <span>{t("Oldest in queue since")} <time dateTime={queue.data.oldest}>{queueTime(queue.data.oldest)}</time></span>}
            {queue.data.last && <span>{t("Last scheduled analysis")} <time dateTime={queue.data.last}>{queueTime(queue.data.last)}</time></span>}
          </span>}
          loading={sched.isLoading || queue.isLoading}
          dot={aiPaused || delayed || !sched.data?.configured || sched.data.attention || sched.data.stale || sched.data.failingSources.length || queue.error ? "bg-warning" : "bg-success"} />}
      </div>

      <Section title="Needs attention" action={<InfoTip>New technique and component pairs (direct, confidence ≥ 0.6; ones you dismissed are left out) and components in the Act-now quadrant of Priorities (30 days).</InfoTip>}>
        {loading || !nov || dd.loading ? <div aria-busy className="space-y-2 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-9" />)}</div>
          : attention.length === 0 ? <p className="px-4 py-6 text-sm text-muted-foreground">Nothing needs attention right now.</p> : (
          <ul className="divide-y">{attention.map((a) => (
            <li key={a.key}><Link to={a.to} params={a.params as never} className="flex items-center gap-3 px-4 py-3 text-sm ease-ui hover:bg-muted/40">
              <Badge tone={a.tone}>{a.kind}</Badge><span className="min-w-0 flex-1 truncate">{a.label}</span><ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
            </Link></li>
          ))}</ul>
        )}
      </Section>

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="lg:col-span-3"><PriorityWidget /></div>
        <Section title="Latest relevant reports" className="lg:col-span-2" action={<Link to="/reports" className="flex items-center gap-1 text-xs font-normal text-primary hover:underline">All reports <ArrowRight className="h-3 w-3" /></Link>}>
          {feed.error || reports.error ? <p role="alert" className="p-4 text-destructive">{(feed.error || reports.error)?.message}</p> : loading || feed.loading ? <div className="space-y-2 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10" />)}</div> :
            relevant.length === 0 ? (
              <EmptyState icon={<FileText className="h-5 w-5" />} title="No relevant reports yet" />
            ) : (
              <ul className="divide-y">
                {[...relevant].sort((a, b) => (b.published_date ?? b.created_at).localeCompare(a.published_date ?? a.created_at)).slice(0, 5).map((r) => {
                  const e = stats.latest.get(r.id);
                  return (
                    <li key={r.id}>
                      <Link to="/reports/$id" params={{ id: r.id }} className="block px-4 py-3 ease-ui hover:bg-muted/40">
                        <div className="truncate text-sm font-medium">{r.title}</div>
                        <div className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground"><span className="truncate">{r.source || "—"}</span><span className="shrink-0 whitespace-nowrap tabular-nums" title={r.published_date ? undefined : "The publisher gave no date; this is when Maribly collected it"}>{r.published_date ?? `collected ${r.created_at.slice(0, 10)}`}</span>{r.published_date && Date.now() - Date.parse(r.published_date) > 180 * 86400e3 && <Badge tone="neutral">older item</Badge>}{e && <span className="ml-auto min-w-0 truncate">{itemSummary(e.validated.ttps.length, [...new Set(e.validated.direct_components.map((d) => d.component_id))].map(name))}</span>}</div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
        </Section>
      </div>

      <div className="space-y-3">
        <More title="Live feed details"><FeedDigest /></More>
        <More title="Most affected components">
          {stats.ranked.length === 0 ? <EmptyState title="No mappings yet">Analyse a report to see affected components.</EmptyState> : (
            <ul className="divide-y">
              {stats.ranked.map(([id, h], i) => (
                <li key={id} className="px-4 py-2.5">
                  <Link to="/component/$id" params={{ id }} className="flex items-center gap-3 text-sm hover:underline">
                    <span className="w-4 tabular-nums text-muted-foreground">{i + 1}</span>
                    <span className="flex-1 truncate">{name(id)}</span>
                    <span className="tabular-nums text-muted-foreground">{h.direct} direct</span>
                  </Link>
                  <div className="ml-7 mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${(h.direct * 2 / maxScore) * 100}%`, opacity: 0.35 + 0.65 * (h.direct * 2 / maxScore) }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </More>
        <More title="Corpus and knowledge base">
      <div className="grid grid-cols-2 gap-3 p-4 md:grid-cols-3 xl:grid-cols-6">
        <Tile icon={FileText} label="Reports" value={visibleReports.length} loading={loading} />
        <Tile icon={ScanSearch} label="Analysed" value={stats.analysed} loading={loading} />
        <Tile icon={ShieldAlert} label="TTPs" value={stats.ttps} loading={loading} />
        <Tile icon={Bug} label="CVEs" value={stats.cves} loading={loading} />
        <Tile icon={ClipboardCheck} label="Pending reviews" value={stats.pending} loading={loading || rv.isLoading} />
        <Tile icon={Database} label="KB last sync" value={lastSync ? new Date(lastSync).toLocaleDateString() : "never"} sub={kb.data?.map((k) => `${k.framework.replace("ATT&CK ", "")} ${k.kb_version}`).join(" · ")} loading={kb.isLoading} />
      </div>

        </More>
        <More title="Colour legend"><div className="p-4"><ColorLegend /></div></More>
      </div>
    </div>
    </TooltipProvider>
  );
}
