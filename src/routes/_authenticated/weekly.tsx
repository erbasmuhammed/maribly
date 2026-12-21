import { SummaryStrip } from "@/components/WorkspaceDesign";
import { Newspaper as NewsIcon, CircleAlert as AttentionIcon, Eye as WatchIcon, List as ListIcon } from "lucide-react";
import { canExport } from "@/lib/accessMode";
import { URGENCY_LABEL } from "@/lib/shipImpact";
import { briefingWindow } from "@/lib/briefScope";
import { useWatch } from "@/components/Watch";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Headline } from "@/components/Headline";
import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Link2, Play, Printer, ShieldCheck, Ship } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState, Skeleton } from "@/components/Flag";
import { Button } from "@/components/ui/button";
import { GlossaryText, UrgencyPill } from "@/components/story/Story";
import { useFeed } from "@/lib/useFeed";
import { weekWindow, weeklyTop } from "@/lib/weekly";
import { SCENARIOS } from "@/lib/scenario";
import { shortSource } from "@/lib/plain";
import { LOCALE, useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/_authenticated/weekly")({
  head: () => ({ meta: [{ title: "This week at sea — Maribly" }] }),
  validateSearch: (search: Record<string, unknown>): { w?: number } => { const w = Number(search["w"]); return Number.isInteger(w) && w > 0 && w <= 12 ? { w } : {}; },
  component: WeeklyPage,
});

/** The week's few news items that matter most for a ship, each with what it means and its scenario. Fixed rules only. */
function WeeklyPage() {
  const { t, lang } = useI18n();
  const { cards, components, loading: fetching, readerLoading, error: feedError } = useFeed();
  const loading = fetching || (readerLoading && !feedError);
  const { w = 0 } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const win = useMemo(() => weekWindow(Date.now(), w), [w]);
  const {ids,configured,waiting}=useWatch();
  const [mine,setMine]=useState(false);
  const [limit,setLimit]=useState(5);
  const [advice,setAdvice]=useState(true);
  const personal=mine&&configured;
  const week=useMemo(()=>weeklyTop(briefingWindow(cards,win).filter(c=>!personal||ids.has(c.item.id)),components,win,limit),[cards,components,win,personal,ids,limit]);
  const fmt = (ms: number) => new Date(ms).toLocaleDateString(LOCALE[lang], { day: "numeric", month: "short", year: "numeric" });
  const exportWeek=async()=>{
    try{
      const {weeklyPdf}=await import("@/lib/weeklyPdf");
      weeklyPdf({period:fmt(win.from)+" – "+fmt(win.to),heading:personal?t("For you"):t("This week at sea"),
        stats:[t("{n} analysed items",{n:week.total}),t("{a} to look at now",{a:week.counts.act}),t("{b} to keep an eye on",{b:week.counts.watch})].join("   ·   "),
        note:t("Selected articles from the period. Multiple articles may describe one event. Verify applicability with the source."),
        rows:week.top.map(({card,impact})=>({headline:card.item.title,urgent:impact.urgency.level==="act",
          meta:[t(URGENCY_LABEL[impact.urgency.level]),shortSource(card.source?.name),card.date.slice(0,10)].join("  ·  "),
          action:!advice?"":[impact.systems.map(s=>s.name).join(", "),t(impact.urgency.reasons[0]??"")].filter(Boolean).join("  ·  ")}))});
    }catch{window.print();}
  };
  const go = (n: number) => navigate({ search: n ? { w: n } : {}, replace: true });
  const copy = async () => { try { await navigator.clipboard.writeText(window.location.href); toast.success(t("Link copied")); } catch { toast.error(t("Could not copy the link")); } };
  return <div className="page-read space-y-5 pb-8">
    <PageHeader eyebrow={t("Read")} title={t("This week at sea")} description={t("This week’s reports and the ship systems they concern. Select a story to explore a related scenario.")} />
    <div className="toolbar flex flex-wrap items-center gap-2 print:hidden">
      <div className="flex items-center gap-1">
        <Button size="sm" variant="outline" aria-label={t("Previous week")} disabled={w >= 12} onClick={() => go(w + 1)}><ChevronLeft /></Button>
        <span className="min-w-[13rem] text-center text-[13px] font-medium tabular-nums">{fmt(win.from)} – {fmt(win.to)}</span>
        <Button size="sm" variant="outline" aria-label={t("Next week")} disabled={w === 0} onClick={() => go(w - 1)}><ChevronRight /></Button>
      </div>
      {w!==0&&<button type="button" className="desk-action" onClick={()=>go(0)}>{t("This week")}</button>}
      <div className="ml-auto flex flex-wrap gap-1">
        {canExport() && <><Button size="sm" disabled={loading||!!feedError||!week.top.length||(personal&&waiting)} onClick={exportWeek}>{t("Download PDF")}</Button>
        <Button size="sm" variant="ghost" onClick={copy}><Link2 />{t("Copy link")}</Button>
        <Button size="sm" variant="ghost" onClick={() => window.print()}><Printer />{t("Print / PDF")}</Button></>}
      </div>
    </div>
    {!loading&&!feedError&&!(personal&&waiting)&&<SummaryStrip items={[
      {label:t("Analysed items"),value:week.total,icon:NewsIcon},
      {label:t("Review now"),value:week.counts.act,icon:AttentionIcon,tone:"amber"},
      {label:t("Watch"),value:week.counts.watch,icon:WatchIcon,tone:"blue"},
      {label:t("Top stories"),value:week.top.length,icon:ListIcon,tone:"green"},
    ]}/>}
    <details className="rounded-xl border bg-card px-4 py-3 text-xs print:hidden">
      <summary className="cursor-pointer font-semibold">{t("Briefing options")}</summary>
      <div className="mt-3 flex flex-wrap items-center gap-5">
        <label><input type="checkbox" checked={personal} disabled={!configured} onChange={e=>setMine(e.target.checked)}/> {t("My watchlist")}</label>
        <label>{t("Maximum stories")} <select className="rounded border bg-background p-2" value={limit} onChange={e=>setLimit(+e.target.value)}>{[1,2,3,4,5].map(n=><option key={n}>{n}</option>)}</select></label>
        <label><input type="checkbox" checked={advice} onChange={e=>setAdvice(e.target.checked)}/> {t("What to check")}</label>
      </div>
    </details>
    <p className="text-xs text-muted-foreground">{personal?t("For you"):t("Home and Weekly count the same maritime and port articles over seven days. The list groups similar reports.")}</p>
    <div className="hidden print:block"><strong>Maribly · {fmt(win.from)} – {fmt(win.to)}</strong> · {t("{n} analysed items",{n:week.total})}</div>
    {feedError ? <p role="alert" className="p-3 text-destructive">{feedError.message}</p> : loading ? <Skeleton className="h-96 rounded-xl" /> : !week.top.length
      ? <div className="card-surface"><EmptyState title={t("Nothing for a ship this week")}>{t("No analysed item in this week is linked to a ship system.")}</EmptyState></div>
      : <ol className="space-y-3">{week.top.map(({ card: c, impact, similar, more }, i) => (
        <li key={c.item.id} data-urgency={impact.urgency.level} className="card-surface break-inside-avoid p-5">
          <div className="flex flex-wrap items-center gap-2 text-[12px] text-muted-foreground">
            <span className="grid h-6 w-6 place-items-center rounded-full bg-primary/12 text-[12px] font-semibold text-primary">{i + 1}</span>
            <UrgencyPill level={impact.urgency.level} reasons={impact.urgency.reasons} className="text-[11px]" />
            {c.item.triage_criterion === "shore" && <span className="rounded-full bg-[#b08a5a]/15 px-1.5 py-px text-[11px] font-medium text-[#8a6a3e] dark:text-[#e0c49a]">{t("Shore & company")}</span>}
            <span>{shortSource(c.source?.name)} · {new Date(c.date).toLocaleDateString(LOCALE[lang], { day: "numeric", month: "short" })}</span>
          </div>
          <h3 className="mt-2 text-[16.5px] font-semibold leading-snug"><Link to="/news/$id" params={{ id: c.item.id }} className="hover:text-primary hover:underline"><Headline title={c.item.title} /></Link></h3>
          {impact.systems.length > 0 && <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13.5px]"><Ship className="h-3.5 w-3.5 text-primary" /><span className="text-muted-foreground">{t("Ship systems involved")}:</span>
            {impact.systems.map((s, k) => <span key={s.id}><Link to="/component/$id" params={{ id: s.id }} className="font-medium hover:text-primary hover:underline">{s.name}</Link>{k < impact.systems.length - 1 ? "," : ""}</span>)}</p>}
          {impact.whatIf && <p className="mt-2 text-[13.5px] leading-relaxed text-foreground/85"><span className="font-medium">{t("On an autonomous ship (hypothetical)")}:</span> <GlossaryText text={t(impact.whatIf)} /></p>}
          {impact.checks.length > 0 && <div className="mt-2 flex gap-2 text-[13px]"><ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" /><span><span className="font-medium">{t("What to check")}:</span> <GlossaryText text={impact.checks.slice(0, 2).map((x) => t(x)).join(" ")} /></span></div>}
          {impact.scenario && <Link to="/news/$id" params={{ id: c.item.id }} className="mt-3 inline-flex items-center gap-1.5 text-[13px] font-medium text-primary hover:underline print:hidden"><Play className="h-3.5 w-3.5" />{t("Read it and play the scenario")}: {t(SCENARIOS[impact.scenario].label)}</Link>}
          {(similar.length > 0 || (more > 0 && impact.systems[0])) && <div className="mt-3 space-y-1 border-t pt-2.5 text-[12.5px] text-muted-foreground print:hidden">
            {similar.length > 0 && <p><span>{t("Same advisory, {n} more", { n: similar.length })}: </span>{similar.slice(0, 4).map((x, k) => <span key={x.item.id}>{k > 0 && " · "}<Link to="/news/$id" params={{ id: x.item.id }} className="hover:text-primary hover:underline">{x.item.title.match(/CVE-\d{4}-\d+/i)?.[0] ?? x.item.title.slice(0, 60)}</Link></span>)}{similar.length > 4 && " …"}</p>}
            {more > 0 && impact.systems[0] && <p><Link to="/component/$id" params={{ id: impact.systems[0].id }} className="hover:text-primary hover:underline">{t("{n} more this week about {name}", { n: more, name: impact.systems[0].name })} →</Link></p>}
          </div>}
        </li>))}</ol>}
    <p className="text-[11.5px] text-muted-foreground">{t("Scenarios are fixed training examples of the mechanism, not predictions or reported incidents. Look now = known exploited or an attack that happened, on a linked ship part.")} {t("At most two items per ship system, so one busy topic does not fill the list.")} {t("Incidents at maritime organisations on shore are marked Shore & company and take at most two places too.")}</p>
  </div>;
}
