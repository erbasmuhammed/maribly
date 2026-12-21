import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { ArrowLeft, Rss } from "lucide-react";
import { computeCoverage, computePriorities, reachOf, timelineFor, useDecisionData, whyComponent, whyGap, whyPriority, whyTechnique } from "@/lib/decision";
import { Badge, EmptyState, Mono, Section, Skeleton } from "@/components/Flag";
import { NoveltyBadge } from "@/components/Novelty";
import { Why } from "@/components/Why";
import { Timeline } from "@/components/Timeline";
import { GapReviewList } from "@/components/GapReviewList";
import { CoverageLegend, CoverageMatrix } from "@/components/CoverageMatrix";
import { TechProfileEditor } from "@/components/TechProfileEditor";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScenarioChips, scenariosForComponents } from "@/components/feed/ScenarioLinks";
import { useT } from "@/lib/i18n";

export const Route = createFileRoute("/_authenticated/component/$id")({
  head: ({ params }) => ({
    meta: [
      { title: `Component ${params.id} — Maribly` },
      { name: "description", content: `Intel, techniques, gaps and timeline for ship component ${params.id}.` },
      { property: "og:title", content: `Component ${params.id} — Maribly` },
      { property: "og:description", content: `Intel, techniques, gaps and timeline for ship component ${params.id}.` },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ComponentPage,
});

function ComponentPage() {
  const { id } = Route.useParams();
  const t = useT();
  const { data } = useDecisionData();
  const [tab, setTab] = useState("overview");
  const c = data?.comps.find((x) => x.id === id);
  const pr = useMemo(() => data && computePriorities(data, { window: 30, downstream: false, impact: "combined" }), [data]);
  const row = pr?.rows.find((r) => r.c.id === id);
  const intel = useMemo(() => (data?.latest ?? []).filter((e) => e.validated.direct_components.some((d) => d.component_id === id && d.component_known !== false)).sort((a, b) => data!.dateOf(b.report_id).localeCompare(data!.dateOf(a.report_id))), [data, id]);
  const downIntel = useMemo(() => (data?.latest ?? []).filter((e) => !intel.includes(e) && e.propagation.some((p) => p.component_id === id)), [data, id, intel]);
  const findings = useMemo(() => (data?.findings ?? []).filter((f) => f.component_id === id), [data, id]);
  const cov = useMemo(() => data && data.kb.length ? computeCoverage(data, "ATT&CK ICS", { kind: "component", value: id }, 0, false) : null, [data, id]);
  const events = useMemo(() => data ? timelineFor(data, { component: id }) : [], [data, id]);
  if (!data) return <Skeleton className="h-96" />;
  if (!c) return <EmptyState title="Component not found"><Link to="/architecture" className="text-primary">Back to architecture</Link></EmptyState>;
  const name = (x: string) => data.comps.find((k) => k.id === x)?.name ?? x;
  const edgesIn = data.edges.filter((e) => e.to_id === id), edgesOut = data.edges.filter((e) => e.from_id === id);
  const reach = reachOf(id, data.edges, data.comps);
  const gaps = data.gaps.filter((g) => g.component_id === id && g.novelty !== "ALREADY_MODELLED" && g.novelty !== "COVERED_BY_EQUIVALENT");
  const techs = [...new Map(findings.map((f) => [`${f.ttp.framework}|${f.ttp.id}`, f])).values()];

  return (
    <div className="page-wide space-y-4">
      <Link to="/priorities" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"><ArrowLeft className="h-3 w-3" />Priorities</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2"><Mono className="text-muted-foreground">{c.id}</Mono><Badge>{c.layer}</Badge>{c.category && <Badge tone="info">{c.category}</Badge>}</div>
          <h2 className="mt-1 text-xl font-semibold tracking-tight">{c.name}</h2>
          {row && <p className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">Priority (30 d): <strong className="text-foreground">{row.quadrant}</strong><Why title="Why this priority?" lines={() => whyPriority(row, "combined", pr!)} /></p>}
        </div>
        <Link to="/feed" search={{ component: id }} className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium hover:bg-muted"><Rss className="h-3.5 w-3.5" />Open feed (split view)</Link>
      </div>
      <Tabs value={tab} onValueChange={setTab}><TabsList className="scroll-row justify-start"><TabsTrigger value="overview">Overview</TabsTrigger><TabsTrigger value="intel">Intel <Mono className="ml-1 opacity-70">{intel.length}</Mono></TabsTrigger><TabsTrigger value="techniques">Techniques <Mono className="ml-1 opacity-70">{techs.length}</Mono></TabsTrigger><TabsTrigger value="gaps">Gaps <Mono className="ml-1 opacity-70">{new Set(gaps.filter((g) => !g.low_confidence).map((g) => g.ttp.id)).size}</Mono></TabsTrigger><TabsTrigger value="timeline">Timeline</TabsTrigger></TabsList></Tabs>

      {tab === "overview" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Section title="Description"><div className="space-y-2 p-4 text-sm"><p>{c.description}</p>{c.component_class?.primary && <p className="text-xs text-muted-foreground">Class: {[c.component_class.primary, c.component_class.secondary].filter(Boolean).join(" / ")}</p>}<p className="text-xs text-muted-foreground">Downstream reach: {reach.size} components</p></div></Section>
          <Section title="Risk in the reference threat model"><div className="grid grid-cols-4 gap-2 p-4 text-center text-xs">{[["Records", c.risk_summary?.risk_records], ["Threats", c.risk_summary?.distinct_threats], ["Max risk", c.risk_summary?.max_residual_risk?.toFixed(2)], ["Above 6.37", c.risk_summary?.above_threshold_6_37]].map(([l, v]) => <div key={l as string} className="rounded-md border p-2"><div className="font-mono text-lg">{v ?? "—"}</div><div className="text-muted-foreground">{l}</div></div>)}</div></Section>
          <Section title="Dependencies"><ul className="space-y-1 p-4 text-xs">
            {edgesIn.map((e) => <li key={`i${e.from_id}`}><span className="text-teal">↑ upstream</span> <Link to="/component/$id" params={{ id: e.from_id }} className="hover:underline"><Mono>{e.from_id}</Mono> {name(e.from_id)}</Link> <span className="text-muted-foreground">— {e.relation}</span></li>)}
            {edgesOut.map((e) => <li key={`o${e.to_id}`} title={e.notes}><span className="text-warning-foreground">↓ feeds</span> <Link to="/component/$id" params={{ id: e.to_id }} className="hover:underline"><Mono>{e.to_id}</Mono> {name(e.to_id)}</Link> <span className="text-muted-foreground">— {e.relation}</span></li>)}
            {!edgesIn.length && !edgesOut.length && <li className="text-muted-foreground">None</li>}
          </ul></Section>
          <Section title="Controls in the reference threat model" count={c.baseline_mitigations?.length ?? 0}><ul className="list-disc space-y-0.5 p-4 pl-8 text-xs">{(c.baseline_mitigations ?? []).map((m) => <li key={m}>{m}</li>)}</ul></Section>
          <Section title={t("Hypothetical scenarios for this part")}><div className="space-y-2 p-4"><p className="text-xs text-muted-foreground">{t("Training replays in the scenario library that involve this part. They are illustrations, not findings.")}</p><ScenarioChips kinds={scenariosForComponents([id])} /></div></Section>
          <div className="lg:col-span-2"><TechProfileEditor id={id} /></div>
        </div>
      )}

      {tab === "intel" && (
        <Section title="Direct intel" count={intel.length}>
          <ul className="divide-y text-xs">
            {intel.map((e) => { const r = data.reportMap.get(e.report_id)!; return (
              <li key={e.id} className="p-3">
                <div className="flex flex-wrap items-center gap-2"><Link to="/reports/$id" params={{ id: r.id }} className="font-medium hover:underline">{r.title}</Link><Why title={`Why is this mapped to ${id}?`} lines={whyComponent(e, id)} /></div>
                <div className="mt-0.5 text-muted-foreground">{r.source} · {new Date(data.dateOf(r.id)).toLocaleDateString()}</div>
              </li>); })}
            {!intel.length && <li className="p-6 text-center text-muted-foreground">No intel maps directly to this component yet.</li>}
          </ul>
          {downIntel.length > 0 && <div className="border-t p-3 text-xs text-muted-foreground">{downIntel.length} more news item(s) could affect this part through the systems it depends on.</div>}
        </Section>
      )}

      {tab === "techniques" && (
        <div className="space-y-4">
          <Section title="Techniques in the news vs the reference threat model" count={techs.length}>
            <ul className="divide-y text-xs">{techs.map((f) => { const e = data.latest.find((x) => x.id === f.extraction_id)!; const t = e.validated.ttps.find((x) => x.id === f.ttp.id && x.framework === f.ttp.framework) ?? f.ttp; return (
              <li key={`${f.ttp.framework}|${f.ttp.id}`} className="flex flex-wrap items-center gap-2 p-3">
                <Link to="/technique/$id" params={{ id: f.ttp.id }} search={{ framework: f.ttp.framework }} className="font-medium hover:underline"><Mono>{f.ttp.id}</Mono> {f.ttp.official_name ?? f.ttp.name}</Link>
                <span className="text-muted-foreground">{f.ttp.framework}</span><NoveltyBadge n={f.novelty} />
                <Why title="Why this technique?" lines={whyTechnique(t, id)} /><Why title="Why this label?" label="Label" lines={() => whyGap(f, data)} />
              </li>); })}
              {!techs.length && <li className="p-6 text-center text-muted-foreground">No techniques mapped yet.</li>}</ul>
          </Section>
          {cov && <Section title="ATT&CK ICS — this component"><div className="space-y-2 p-3"><CoverageLegend /><CoverageMatrix cells={cov.cells} tactics={cov.tactics} framework="ATT&CK ICS" mini /></div></Section>}
        </div>
      )}

      {tab === "gaps" && <GapReviewList findings={gaps} names={Object.fromEntries(data.comps.map((k) => [k.id, k.name]))} reviews={data.reviews} />}
      {tab === "timeline" && <Timeline events={events} />}
    </div>
  );
}
