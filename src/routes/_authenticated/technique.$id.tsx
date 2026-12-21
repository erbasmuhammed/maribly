import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo } from "react";
import { legacyIndex, tacticLabel, timelineFor, useDecisionData, whyGap, whyTechnique } from "@/lib/decision";
import { Badge, EmptyState, Mono, Section, Skeleton } from "@/components/Flag";
import { NoveltyBadge } from "@/components/Novelty";
import { Why } from "@/components/Why";
import { Timeline } from "@/components/Timeline";
import { ScenarioChips, scenariosForComponents } from "@/components/feed/ScenarioLinks";
import { useT } from "@/lib/i18n";

type Search = { framework?: string | undefined };
export const Route = createFileRoute("/_authenticated/technique/$id")({
  validateSearch: (s: Record<string, unknown>): Search => ({ framework: typeof s["framework"] === "string" ? s["framework"] : undefined }),
  head: ({ params }) => ({
    meta: [
      { title: `Technique ${params.id} — Maribly` },
      { name: "description", content: `Where the reference threat model expects technique ${params.id}, where the news shows it, and when.` },
      { property: "og:title", content: `Technique ${params.id} — Maribly` },
      { property: "og:description", content: `Where the reference threat model expects technique ${params.id}, where the news shows it, and when.` },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: TechniquePage,
});

function TechniquePage() {
  const tr = useT();
  const { id } = Route.useParams();
  const { framework: fwParam } = Route.useSearch();
  const { data } = useDecisionData();
  const kb = data?.kb.filter((k) => k.technique_id === id) ?? [];
  const legacyHit = data?.crosswalk.find((c) => c.old_id === id && c.new_id && (!fwParam || c.framework === fwParam));
  const framework = fwParam ?? kb[0]?.framework ?? legacyHit?.framework ?? "ATT&CK ICS";
  const t = kb.find((k) => k.framework === framework) ?? (legacyHit ? data?.kb.find((k) => k.framework === framework && k.technique_id === legacyHit.new_id) : undefined);
  const curId = t?.technique_id ?? id;
  const canon = data ? data.nov.resolve(framework, curId).canonical : "";
  const baseline = data ? [...(data.nov.idx.get(canon)?.values() ?? [])] : [];
  const findings = useMemo(() => (data?.findings ?? []).filter((f) => f.ttp.framework === framework && data!.nov.resolve(f.ttp.framework, f.ttp.id).canonical === canon), [data, framework, canon]);
  const events = useMemo(() => data ? timelineFor(data, { technique: { framework, id: curId } }) : [], [data, framework, curId]);
  if (!data) return <Skeleton className="h-96" />;
  if (!t && !findings.length && !baseline.length) return <EmptyState title={`Technique ${id} not found`}><Link to="/coverage" className="text-primary">Back to coverage</Link></EmptyState>;
  const legacy = legacyIndex(data.crosswalk).get(`${framework}|${curId}`) ?? [];
  const reports = [...new Set(findings.map((f) => f.report_id))];
  const name = (c: string) => data.comps.find((k) => k.id === c)?.name ?? c;

  return (
    <div className="page-wide space-y-4">
      <div>
        <div className="flex flex-wrap items-center gap-2"><Badge>{framework}</Badge><Mono>{curId}</Mono>{legacy.length > 0 && <span className="text-xs text-muted-foreground">legacy {legacy.join(", ")}</span>}{curId !== id && <span className="text-xs text-muted-foreground">(you opened legacy id {id})</span>}</div>
        <h2 className="mt-1 text-xl font-semibold tracking-tight">{t?.name ?? findings[0]?.ttp.name ?? id}</h2>
        {t && <p className="mt-1 text-xs text-muted-foreground">Tactic: {t.tactics.map(tacticLabel).join(", ")}</p>}
        {t?.description_short && <p className="mt-2 max-w-3xl text-sm">{t.description_short}</p>}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="The reference threat model expects it for" count={baseline.length}>
          <ul className="divide-y text-xs">{baseline.map((b) => <li key={b.component_id} className="p-3"><Link to="/component/$id" params={{ id: b.component_id }} className="font-medium hover:underline"><Mono>{b.component_id}</Mono> {name(b.component_id)}</Link><div className="text-muted-foreground">{b.threat_id} · {b.records} record(s) · max risk {b.max_residual_risk ?? "—"} · {b.consequence}</div></li>)}
            {!baseline.length && <li className="p-6 text-center text-muted-foreground">The reference threat model does not list it for any part.</li>}</ul>
        </Section>
        <Section title="Seen in the news on" count={new Set(findings.map((f) => f.component_id)).size}>
          <ul className="divide-y text-xs">{findings.map((f) => { const e = data.latest.find((x) => x.id === f.extraction_id)!; const vt = e.validated.ttps.find((x) => x.id === f.ttp.id && x.framework === f.ttp.framework) ?? f.ttp; return (
            <li key={`${f.extraction_id}|${f.component_id}`} className="flex flex-wrap items-center gap-2 p-3">
              <Link to="/component/$id" params={{ id: f.component_id }} className="font-medium hover:underline"><Mono>{f.component_id}</Mono> {name(f.component_id)}</Link><NoveltyBadge n={f.novelty} />
              <Why title="Why this technique?" lines={whyTechnique(vt, f.component_id)} /><Why title="Why this label?" label="Label" lines={() => whyGap(f, data)} />
              <div className="w-full truncate text-muted-foreground">{data.reportMap.get(f.report_id)?.title}</div>
            </li>); })}
            {!findings.length && <li className="p-6 text-center text-muted-foreground">Not seen in the news yet.</li>}</ul>
        </Section>
      </div>
      <Section title={tr("Hypothetical scenarios on these parts")}><div className="space-y-2 p-4"><p className="text-xs text-muted-foreground">{tr("Library replays that involve the parts this technique is seen on or expected for. Illustrations, not findings.")}</p><ScenarioChips kinds={scenariosForComponents([...new Set([...findings.map((f) => f.component_id), ...baseline.map((b) => b.component_id)])])} /></div></Section>
      <Section title="Related items" count={reports.length}>
        <ul className="divide-y text-xs">{reports.map((r) => <li key={r} className="p-3"><Link to="/reports/$id" params={{ id: r }} className="font-medium hover:underline">{data.reportMap.get(r)?.title}</Link><span className="ml-2 text-muted-foreground">{new Date(data.dateOf(r)).toLocaleDateString()}</span></li>)}</ul>
      </Section>
      <Section title="Timeline"><div className="p-4"><Timeline events={events} /></div></Section>
    </div>
  );
}
