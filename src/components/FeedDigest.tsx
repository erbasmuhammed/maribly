import { Link } from "@tanstack/react-router";
import { Headline } from "@/components/Headline";
import { useMemo } from "react";
import { Rss } from "lucide-react";
import { useFeed } from "@/lib/useFeed";
import { formatLag, isNewItem, lagStats, MIN_LIVE_FOR_METRIC } from "@/lib/feed";
import { Badge, Mono, Section, Skeleton } from "@/components/Flag";

const WEEK = 7 * 86400e3;
const isRecent = (iso: string, ms: number) => Date.now() - Date.parse(iso) <= ms;

/** Components directly mapped from feed items published/fetched in the last 7 days. */
export function useNewIntel() {
  const { cards } = useFeed();
  return useMemo(() => new Set(cards.filter((c) => c.item.status === "done" && isRecent(c.item.fetched_at, WEEK)).flatMap((c) => c.direct.filter((d) => d.confidence >= 0.6).map((d) => d.id))), [cards]);
}

export function FeedDigest() {
  const { cards, loading } = useFeed();
  const d = useMemo(() => {
    const live = cards.filter((c) => c.item.status !== "duplicate");
    const win = (ms: number) => live.filter((c) => isRecent(c.item.fetched_at, ms));
    const day = live.filter((c) => isNewItem(c.item)), week = win(WEEK);
    const rel = (xs: typeof live) => xs.filter((c) => ["relevant", "extracting", "done"].includes(c.item.status)).length;
    const comp = new Map<string, { name: string; n: number }>();
    for (const c of week) for (const x of c.direct.filter((x) => x.confidence >= 0.6)) comp.set(x.id, { name: x.name, n: (comp.get(x.id)?.n ?? 0) + 1 });
    const gaps = live.filter((c) => c.newToModel + c.newForComponent > 0).sort((a, b) => Date.parse(b.date) - Date.parse(a.date)).slice(0, 4);
    const done = live.filter((c) => c.item.status === "done");
    const lag = lagStats(done.filter((c) => c.live === "live").map((c) => c.lag));
    const backfill = live.filter((c) => c.live === "backfill").length;
    return { lag, backfill, day: day.length, dayRel: rel(day), week: week.length, weekRel: rel(week), top: [...comp.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 5), gaps };
  }, [cards]);
  return (
    <Section title="What's new — live feed" action={<Link to="/feed" className="flex items-center gap-1 text-[11px] normal-case tracking-normal text-teal hover:underline"><Rss className="h-3.5 w-3.5" />Open feed</Link>}>
      {loading ? <Skeleton className="m-4 h-20" /> : (
        <div className="grid gap-4 p-4 md:grid-cols-3">
          <div className="grid grid-cols-2 gap-2">
            {[["Last 24 h", d.day, d.dayRel], ["Last 7 days", d.week, d.weekRel]].map(([l, n, r]) => (
              <div key={String(l)} className="rounded-md border p-3">
                <div className="text-[11.5px] text-muted-foreground">{l}</div>
                <div className="font-mono text-xl font-semibold">{n}</div>
                <div className="text-[11px] text-muted-foreground">{r} relevant</div>
              </div>
            ))}
          </div>
          <div>
            <div className="mb-1.5 text-[11.5px] text-muted-foreground">Top affected (7 days)</div>
            {d.top.length ? <ul className="space-y-1 text-xs">{d.top.map(([id, v]) => (
              <li key={id}><Link to="/feed" search={{ component: id }} className="flex items-center gap-2 hover:underline"><Mono>{id}</Mono><span className="truncate">{v.name}</span><span className="ml-auto font-mono">{v.n}</span></Link></li>
            ))}</ul> : <p className="text-xs text-muted-foreground">No analysed feed items this week.</p>}
          </div>
          <div>
            <div className="mb-1.5 text-[11.5px] text-muted-foreground">Latest new attack paths</div>
            {d.gaps.length ? <ul className="space-y-1.5 text-xs">{d.gaps.map((c) => (
              <li key={c.item.id} className="flex items-start gap-2">
                {c.newToModel > 0 ? <Badge tone="notfound">new to model</Badge> : <Badge tone="mismatch">new for comp.</Badge>}
                {c.item.report_id ? <Link to="/news/$id" params={{ id: c.item.id }} className="line-clamp-1 hover:underline"><Headline title={c.item.title} /></Link> : <span className="line-clamp-1">{c.item.title}</span>}
              </li>
            ))}</ul> : <p className="text-xs text-muted-foreground">No gaps from the feed yet.</p>}
          </div>
        </div>
      )}
    </Section>
  );
}

/** Publication → integration latency for live feed items (research metric; shown on Evaluation). */
export function LatencyPanel() {
  const { cards, loading } = useFeed();
  const d = useMemo(() => {
    const live = cards.filter((c) => c.item.status !== "duplicate");
    return { lag: lagStats(live.filter((c) => c.item.status === "done" && c.live === "live").map((c) => c.lag)), backfill: live.filter((c) => c.live === "backfill").length };
  }, [cards]);
  return (
    <Section title="Publication → integration latency">
      {loading ? <Skeleton className="m-4 h-16" /> : (
        <div className="p-4 text-sm">
          {d.lag.n < MIN_LIVE_FOR_METRIC ? <div className="font-medium">Not enough live items yet</div>
            : <div className="font-semibold tabular-nums">median {formatLag(d.lag.median)} · mean {formatLag(d.lag.mean)} · p90 {formatLag(d.lag.p90)}</div>}
          <div className="mt-1 text-xs text-muted-foreground">n = {d.lag.n} live items · {d.backfill} backfill excluded. Live = published after the source started being monitored and analysed by a scheduled run; backfill, undated items and manual imports are excluded.</div>
        </div>
      )}
    </Section>
  );
}
