import { ResetFilters } from "@/components/WorkspaceDesign";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { ArrowDownRight, ArrowUpRight, Minus, Sparkles } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState, Skeleton } from "@/components/Flag";
import { Spark } from "@/components/intel/ItemList";
import { useFeed } from "@/lib/useFeed";
import { analysed, trends, type TrendRow } from "@/lib/intel";
import { LOCALE, useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/_authenticated/trends")({
  head: () => ({ meta: [{ title: "Trends — Maribly" }] }),
  component: TrendsPage,
});

const LAST = "maribly-trends-last-visit";

function TrendsPage() {
  const { t, lang } = useI18n();
  const { cards, loading } = useFeed();
  const data = useMemo(() => trends(cards), [cards]);
  // "Since your last visit" is a per-browser convenience; without storage it simply stays hidden.
  const [since, setSince] = useState<number | null>(null);
  useEffect(() => {
    try { const v = Number(localStorage.getItem(LAST) ?? 0); setSince(v || null); localStorage.setItem(LAST, String(Date.now())); } catch { /* storage unavailable */ }
  }, []);
  const fresh = since ? analysed(cards).filter((c) => Date.parse(c.item.processed_at ?? c.item.fetched_at) > since) : [];
  const fastest=data.parts.find(r=>r.change>0);
  const freshGaps = fresh.reduce((n, c) => n + c.newToModel + c.newForComponent, 0);
  return (
    <div className="page-wide space-y-5">
      <PageHeader eyebrow={t("Research")} title={t("Trends")} description={t("Which attack techniques and ship parts appear more often in the news. Weekly counts of attacks, vulnerabilities and security findings over the last eight weeks; rising compares the last two weeks with the four before.")} />
      {fastest&&!loading&&<Link to="/component/$id" params={{id:fastest.key}} className="block rounded-xl border bg-gradient-to-r from-primary/10 to-transparent p-4 text-sm">
        <span className="block text-xs font-medium text-primary">{t("Largest weekly increase in coverage")}</span>
        <strong>{fastest.label}</strong> · {t("{a} articles per week in the last two weeks, up from {b} in the preceding four. This measures reporting frequency.",{a:fastest.recent/2,b:fastest.before/4})}
      </Link>}
      {since && fresh.length>0 && <div className="flex flex-wrap items-center gap-3 rounded-xl border-l-2 border-primary bg-accent/30 px-4 py-3 text-[13px]">
        <Sparkles className="h-4 w-4 text-primary" />
        <span>{t("Since your last visit ({date}): {n} newly analysed items, {g} new gaps.", { date: new Date(since).toLocaleString(LOCALE[lang], { dateStyle: "medium", timeStyle: "short" }), n: fresh.length, g: freshGaps })}</span>
        {fresh.length > 0 && <Link to="/feed" className="ml-auto text-xs font-medium text-primary hover:underline">{t("Open the news")}</Link>}
      </div>}
      {loading ? <Skeleton className="h-96 rounded-xl" /> : (
        <div className="grid gap-5 lg:grid-cols-2">
          <TrendTable title={t("Attack techniques")} rows={data.techniques} link={(r) => <Link to="/technique/$id" params={{ id: r.sub! }} search={{ framework: r.key.split("|")[0]! }} className="hover:text-primary hover:underline">{r.label}</Link>} />
          <TrendTable title={t("Ship parts")} rows={data.parts} link={(r) => <Link to="/component/$id" params={{ id: r.key }} className="hover:text-primary hover:underline">{r.label}</Link>} />
        </div>
      )}
    </div>
  );
}

function TrendTable({ title, rows, link }: { title: string; rows: TrendRow[]; link: (r: TrendRow) => React.ReactNode }) {
  const [rising,setRising]=useState(false);
  const [rates,setRates]=useState(true);
  const [query,search]=useState("");
  const visible=rows.filter(r=>(!rising||r.change>.25)&&[r.label,r.key,r.sub].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  const [expanded,setExpanded] = useState(false);
  const { t } = useI18n();
  return (
    <section className="card-surface overflow-hidden">
      <h3 className="border-b border-border/60 px-4 py-3 text-[14px] font-semibold">{title}<span className="mt-1 block text-[11px] font-normal text-muted-foreground">{t("Last 2 weeks · preceding 4 · total over 8")}</span></h3>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/30 px-4 py-2 text-xs">
        <label className="flex items-center gap-2"><input type="checkbox" checked={rising} onChange={()=>setRising(!rising)}/>{t("Rising only")}</label>
        <div className="seg-track">{[t("Weekly average"),t("Totals")].map((s,i)=><button type="button" className="seg-btn" key={s} aria-pressed={rates===(i===0)} onClick={()=>setRates(i===0)}>{s}</button>)}</div>
      </div>
      <div className="desk-inline">
        <input type="search" value={query} aria-label={title} placeholder={title} onChange={e=>search(e.target.value)}/>
        <span className="text-xs tabular-nums text-muted-foreground">{visible.length} / {rows.length}</span>
        {(rising||query)&&<ResetFilters onReset={()=>{search("");setRising(false);}}/>}
      </div>
      {(rising||query)&&!visible.length?<EmptyState title={t("No items match")}/>:!rows.length ? <EmptyState title={t("Nothing in the last eight weeks")} /> : (
        <ul className="divide-y text-[12.5px]">
          {visible.slice(0,expanded?visible.length:15).map((r) => (
            <li key={r.key} className="flex items-center gap-3 px-4 py-2">
              <span className="w-5 shrink-0">{r.change > 0.25 ? <ArrowUpRight className="h-4 w-4 text-destructive" /> : r.change < -0.25 ? <ArrowDownRight className="h-4 w-4 text-success" /> : <Minus className="h-4 w-4 text-muted-foreground" />}</span>
              <span className="line-clamp-2 min-w-0 flex-1 sm:truncate">{link(r)}{r.sub && <span className="ml-1.5 font-mono text-[11px] text-muted-foreground">{r.sub}</span>}</span>
              <Spark values={r.weeks} warn={r.change > 0.25} />
              <span className="w-[6.25rem] shrink-0 text-right font-mono sm:w-24 text-[11px] text-muted-foreground" title={t("Last 2 weeks · 4 weeks before")}><b className="text-foreground">{rates?+(r.recent/2).toFixed(2):r.recent}</b> · {rates?r.before/4:r.before}<span className="block">{t("8 weeks · {n}",{n:r.total})}</span></span>
            </li>
          ))}
          {visible.length>15&&<li><button type="button" aria-expanded={expanded} className="w-full px-4 py-3 text-center font-medium text-primary hover:bg-muted/40" onClick={()=>setExpanded(!expanded)}>{expanded?t("Show less"):t("Show all {n}",{n:visible.length})}</button></li>}
        </ul>
      )}
    </section>
  );
}
