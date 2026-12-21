import { SummaryStrip } from "@/components/WorkspaceDesign";
import { Newspaper as NewsIcon, Siren as IncidentIcon, ShieldAlert as CveIcon, SearchCheck as GapIcon } from "lucide-react";
import { canExport } from "@/lib/accessMode";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Printer } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Skeleton } from "@/components/Flag";
import { Button } from "@/components/ui/button";
import { NoveltyBadge } from "@/components/Novelty";
import { ItemList } from "@/components/intel/ItemList";
import { useFeed } from "@/lib/useFeed";
import { incidents, reportedIncident, kindOf, threatParts } from "@/lib/intel";
import { maritimeStory } from "@/lib/shipThreat";
import { LOCALE, useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/_authenticated/briefs")({
  head: () => ({ meta: [{ title: "Brief — Maribly" }] }),
  component: BriefPage,
});

/** A printable digest of the period, built from stored analyses only (no AI writing). */
function BriefPage() {
  const { t, lang } = useI18n();
  const { cards, components, loading: fetching, analysisLoading, error: feedError } = useFeed();
  const loading = fetching || (analysisLoading && !feedError);
  const [days, setDays] = useState(7);
  const b = useMemo(() => {
    const since = Date.now() - days * 86400e3;
    const inRange = cards.filter((c) => maritimeStory(c) && Date.parse(c.date) >= since && Date.parse(c.date) < since + days * 86400e3).sort((a, b2) => b2.priority - a.priority);
    const attacks = inRange.filter(reportedIncident);
    const vulns = inRange.filter((c) => kindOf(c) === "vulnerability");
    const seen = new Set<string>();
    const gaps = inRange.flatMap((c) => c.gaps).filter((g) => (g.novelty === "NEW_TO_MODEL" || g.novelty === "NEW_FOR_COMPONENT") && !g.context_only && !seen.has(`${g.component_id}|${g.ttp.id}`) && seen.add(`${g.component_id}|${g.ttp.id}`));
    const parts = new Map<string, number>(), techs = new Map<string, { name: string; n: number }>();
    for (const c of [...attacks, ...vulns]) {
      for (const p of threatParts(c)) parts.set(p, (parts.get(p) ?? 0) + 1);
      for (const x of c.ttps) techs.set(x.id, { name: x.name, n: (techs.get(x.id)?.n ?? 0) + 1 });
    }
    return { inRange, unique:incidents(inRange).length, total: inRange.length, attacks, vulns, gaps, parts: [...parts.entries()].sort((a, c) => c[1] - a[1]).slice(0, 6), techs: [...techs.entries()].sort((a, c) => c[1].n - a[1].n).slice(0, 8) };
  }, [cards, days]);
  const name = (id: string) => components.find((c) => c.id === id)?.name ?? id;
  const to = new Date(), from = new Date(Date.now() - days * 86400e3);
  const fmt = (d: Date) => d.toLocaleDateString(LOCALE[lang], { day: "numeric", month: "long", year: "numeric" });
  return (
    <div className="page-read space-y-5 print:max-w-none">
      <PageHeader eyebrow={t("Read")} title={t("Brief")} description={`${fmt(from)} – ${fmt(to)} · ${t("Compiled from stored analyses")}`}
        actions={<div className="flex flex-wrap items-center gap-2 print:hidden"><div className="seg-track">{[7, 14, 30].map((d) => <button key={d} type="button" className="seg-btn" aria-pressed={days === d} onClick={() => setDays(d)}>{t("{n} days", { n: d })}</button>)}</div>{canExport() && <Button size="sm" variant="outline" onClick={() => window.print()}><Printer className="h-3.5 w-3.5" />{t("Print / PDF")}</Button>}</div>} />
      {feedError ? <p role="alert" className="p-3 text-destructive">{feedError.message}</p> : loading ? <Skeleton className="h-96 rounded-xl" /> : <>
        <details className="rounded-xl border bg-card px-4 py-3 text-sm"><summary className="cursor-pointer font-medium">{t("All analysed maritime reports")} · {b.total}</summary><p className="my-3 text-muted-foreground">{t("The weekly reader uses a narrower selection. This view also includes maritime reports outside that selection.")}</p><ItemList items={b.inRange} max={Math.max(1,b.total)} /></details>
        <SummaryStrip items={[
          {label:t("Analysed items"),value:b.total,icon:NewsIcon},
          {label:t("Observed attacks"),value:b.attacks.length,icon:IncidentIcon,tone:"amber"},
          {label:t("Vulnerabilities"),value:b.vulns.length,icon:CveIcon,tone:"blue"},
          {label:t("New gaps"),value:b.gaps.length,icon:GapIcon,tone:"green"}
        ]}/>
        <p className="text-xs text-muted-foreground">{t("{n} incident groups after combining related reports. The counters above count articles and model gaps.",{n:b.unique})}</p>
        <Section title={t("Observed attacks")} empty={t("No individual attacks reported in this period.")}>{b.attacks.length > 0 && <ItemList items={b.attacks} max={10} />}</Section>
        <Section title={t("Vulnerabilities")} empty={t("No vulnerability was reported in this period.")}>{b.vulns.length > 0 && <ItemList items={b.vulns} max={10} />}</Section>
        <Section title={t("New for the reference threat model")} empty={t("Nothing new for the threat model in this period.")}>{b.gaps.length > 0 && <ul className="divide-y text-[12.5px]">{b.gaps.slice(0, 12).map((g) => <li key={`${g.component_id}|${g.ttp.id}`} className="flex flex-wrap items-center gap-2 py-2"><Link to="/component/$id" params={{ id: g.component_id }} className="font-medium hover:underline">{name(g.component_id)}</Link><span className="font-mono text-[11px]">{g.ttp.id}</span><span>{g.ttp.official_name ?? g.ttp.name}</span><NoveltyBadge n={g.novelty} /></li>)}</ul>}</Section>
        <div className="grid gap-4 sm:grid-cols-2">
          <Section title={t("Most affected parts")} empty="—">{b.parts.length > 0 && <ul className="space-y-1 text-[12.5px]">{b.parts.map(([id, n]) => <li key={id} className="flex justify-between"><Link to="/component/$id" params={{ id }} className="hover:underline">{name(id)}</Link><span className="font-mono">{n}</span></li>)}</ul>}</Section>
          <Section title={t("Most reported techniques")} empty="—">{b.techs.length > 0 && <ul className="space-y-1 text-[12.5px]">{b.techs.map(([id, x]) => <li key={id} className="flex justify-between gap-2"><span className="truncate"><span className="font-mono text-[11px]">{id}</span> {x.name}</span><span className="font-mono">{x.n}</span></li>)}</ul>}</Section>
        </div>
      </>}
    </div>
  );
}

function Section({ title, empty, children }: { title: string; empty: string; children: React.ReactNode }) {
  return <section className="card-surface break-inside-avoid px-4 py-3"><h3 className="mb-1 text-[14px] font-semibold">{title}</h3>{children || <p className="py-2 text-xs text-muted-foreground">{empty}</p>}</section>;
}
