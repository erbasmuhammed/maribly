import { ResetFilters } from "@/components/WorkspaceDesign";
import { TrainingShelf } from "@/components/TrainingShelf";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, Box, GitBranch, Newspaper, Search, Workflow, X } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { ScenarioPanel } from "@/components/feed/ScenarioPanel";
import { SCENARIO_GROUPS, scenarioGroup, scenarioIcon } from "@/components/feed/scenarioMeta";
import { fetchComponents } from "@/lib/data";
import { useIsDark } from "@/lib/useIsDark";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { SCENARIO_KINDS, isScenarioKind, pickScenarios, scenarioArticleInput, scenarioDefinition, type ScenarioKind } from "@/lib/scenario";
import { memoBySnapshot } from "@/lib/memo";
import { useFeed, type FeedCard } from "@/lib/useFeed";
import { newsKind, relatedComponents } from "@/lib/newsKind";
import { maritimeStory } from "@/lib/shipThreat";
import { articleUrgency } from "@/lib/shipImpact";
import { UrgencyPill } from "@/components/story/Story";
import { shortSource } from "@/lib/plain";
import { LOCALE, useI18n } from "@/lib/i18n";
import { scenarioExperience } from "@/lib/scenarioExperience";
import { hasWebGL } from "@/components/ship/layout";

export const Route = createFileRoute("/_authenticated/scenarios")({
  head: () => ({ meta: [{ title: "Scenario library — Maribly" }] }),
  validateSearch: (search: Record<string, unknown>): { s?: ScenarioKind } => { const v = search["s"]; return typeof v === "string" && isScenarioKind(v) ? { s: v } : {}; },
  component: ScenarioLibrary,
});

const DEFAULT: ScenarioKind = "ais_spoofing";

const scenariosInNews = memoBySnapshot((cards: FeedCard[]) => {
    const m = new Map<ScenarioKind, typeof cards>();
    for (const c of cards) {
      const v = c.ext?.validated;
      if (!v || !maritimeStory(c)) continue;
      for (const p of pickScenarios(scenarioArticleInput(c.item, relatedComponents(v), v))) {
        const list = m.get(p.kind);
        if (list) list.push(c);
        else m.set(p.kind, [c]);
      }
    }
    for (const list of m.values()) list.sort((a, b) => b.date.localeCompare(a.date));
    return m;
  });

function ScenarioLibrary() {
  const t = useT();
  const { lang } = useI18n();
  const dark = useIsDark();
  // Which news items the same fixed rules would illustrate with each family (the link back from library to news).
  const { cards, loading, readerLoading, error } = useFeed();
  const inNews = scenariosInNews(cards);
  const navigate = useNavigate({ from: Route.fullPath });
  const { s } = Route.useSearch();
  const [webgl, setWebgl] = useState(false);
  useEffect(() => setWebgl(hasWebGL()), []);
  const { data: components, isLoading: componentsLoading } = useQuery({ queryKey: ["components"], queryFn: fetchComponents });
  const name = (id: string) => components?.find((c) => c.id === id)?.name ?? id;
  const [group, setGroup] = useState("all");
  const [query, setQuery] = useState("");
  const [compact,collapse]=useState(false);
  const [format,setFormat]=useState("all");
  const [result,filterResult]=useState("");
  const [browse, setBrowse] = useState(false);
  const selected = s ?? DEFAULT;
  const def = scenarioDefinition(selected);
  const panel = useRef<HTMLDivElement>(null);
  const select = (kind: ScenarioKind, close = true) => {
    void navigate({ search: { s: kind }, replace: true, resetScroll: false });
    if (close) {
      setBrowse(false);
      requestAnimationFrame(() => {
        if (panel.current && panel.current.getBoundingClientRect().top < 68) panel.current.scrollIntoView({block:"start"});
      });
    }
  };

  // Search the translated label, the English label and the affected component ids/names.
  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const hit = (k: ScenarioKind) => !q || [t(scenarioDefinition(k).label), scenarioDefinition(k).label, ...scenarioDefinition(k).components.flatMap((id) => [id, name(id)])].some((x) => x.toLowerCase().includes(q));
    return SCENARIO_GROUPS.filter((g) => group === "all" || g.id === group).map((g) => ({ ...g, kinds: g.kinds.filter(k=>hit(k)&&(format==="all"||(format==="sea"?scenarioExperience(k).view==="sea":scenarioExperience(k).view!=="sea"))&&(!result||(k==="gnss_spoofing"?"collision":scenarioExperience(k).escalation?.incident)===result)) })).filter((g) => g.kinds.length);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, group, t, components,result,format]);
  const visible = groups.flatMap((g) => g.kinds);

  const at = visible.indexOf(selected);
  const move = (offset: number) => {
    if (!visible.length) return;
    const target = at < 0 ? (offset > 0 ? 0 : visible.length - 1) : (at + offset + visible.length) % visible.length;
    select(visible[target]!);
  };
  // Arrow keys move through the visible list; focus follows the selection.
  const list = useRef<HTMLDivElement>(null);
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const i = visible.indexOf(selected);
    const next = visible[Math.min(visible.length - 1, Math.max(0, (i < 0 ? 0 : i) + (e.key === "ArrowDown" ? 1 : -1)))];
    if (!next) return;
    select(next, false);
    requestAnimationFrame(() => list.current?.querySelector<HTMLElement>(`[data-kind="${next}"]`)?.focus());
  };
  // Keep the selection visible inside the list without scrolling the page itself.
  useEffect(() => {
    const box = list.current, el = box?.querySelector<HTMLElement>(`[data-kind="${selected}"]`);
    if (!box || !el) return;
    const top = el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    if (top < box.scrollTop + 24) box.scrollTop = Math.max(0, top - 32);
    else if (top + el.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = top + el.offsetHeight - box.clientHeight + 8;
  }, [selected, groups, browse]);

  return <div className="page-wide space-y-5 pb-6">
    <PageHeader eyebrow={t("Research")} title={t("Scenario library")}
      
      actions={<div className="flex flex-wrap items-center gap-2">
        <button type="button" className="lab-button max-lg:!hidden" aria-expanded={!compact} onClick={()=>collapse(!compact)}>{t(compact?"Browse scenarios":"Focus view")}</button>
        <button type="button" className="inline-flex min-h-10 items-center gap-2 rounded-lg border bg-card px-3 text-sm font-medium lg:hidden" aria-controls="scenario-browser" aria-expanded={browse} onClick={() => setBrowse(v => !v)}>{t("Browse scenarios")}<ChevronDown className={cn("size-4", browse && "rotate-180")}/></button>
        <div className="inline-flex items-center gap-1 rounded-xl border bg-card p-0.5">
          <button type="button" className="scenario-skip" disabled={!visible.length} aria-label={t("Previous scenario")} onClick={() => move(-1)}><ChevronLeft className="size-4"/></button>
          <span className="min-w-14 text-center font-mono text-xs tabular-nums">{at < 0 ? "—" : String(at + 1).padStart(2, "0")} / {visible.length}</span>
          <button type="button" className="scenario-skip" disabled={!visible.length} aria-label={t("Next scenario")} onClick={() => move(1)}><ChevronRight className="size-4"/></button>
        </div>
      </div>} />
    <div className={cn("grid items-start gap-4",!compact&&"lg:grid-cols-[270px_minmax(0,1fr)]")}>
      <aside id="scenario-browser" className={cn("min-w-0 space-y-3 rounded-2xl border bg-card p-3 shadow-card lg:sticky lg:top-[84px]", compact&&"lg:hidden",!browse && "max-lg:hidden")}>
        <div className="desk-scenario-filter">
          <strong>{t("Scenarios")} · {visible.length}</strong>
          {(query||result||group!=="all"||format!=="all")&&<ResetFilters onReset={()=>{setGroup("all");filterResult("");setFormat("all");setQuery("");}}/>}
        </div>
        <div className="desk-format" role="group" aria-label={t("View type")}>
          {([["all","All"],["sea","3D sea replay"],["graph","System diagram"]] as const).map(([v,label])=>
            <button type="button" key={v} aria-pressed={format===v} onClick={()=>setFormat(v)}>{t(label)}</button>)}
        </div>
        <select aria-label={t("Physical outcome")} className="w-full rounded-lg border bg-background p-2 text-xs" value={result} onChange={e=>filterResult(e.target.value)}>
            {[["","All outcomes"],["collision","Collision"],["near_miss","Near miss"],["grounding","Grounding"],["stop","Mission suspended"]].map(([value,label])=><option key={value} value={value}>{t(label!)}</option>)}
          </select>
          <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("Search scenarios or components")} aria-label={t("Search scenarios or components")}
            className="h-9 w-full rounded-lg border bg-background pl-8 pr-8 text-[13px] outline-none ease-ui placeholder:text-muted-foreground focus:border-primary/50 focus:ring-2 focus:ring-primary/15" />
          {query && <button type="button" onClick={() => setQuery("")} aria-label={t("Clear")} className="absolute right-1.5 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-muted"><X className="h-3.5 w-3.5" /></button>}
        </div>
        <div className="flex flex-wrap gap-1" role="group" aria-label={t("Scenario focus")}>
          {[{ id: "all", label: "All", title: "All scenarios", n: SCENARIO_KINDS.length }, ...SCENARIO_GROUPS.map((g) => ({ id: g.id, label: g.short, title: g.label, n: g.kinds.length }))].map((g) => (
            <button key={g.id} type="button" aria-pressed={group === g.id} title={t(g.title)} onClick={() => setGroup(g.id)}
              className={cn("rounded-lg border px-2.5 py-1.5 text-xs ease-ui", group === g.id ? "border-primary/50 bg-primary/10 text-primary" : "text-muted-foreground hover:border-primary/30 hover:text-foreground")}>
              {t(g.label)} <span className="tabular-nums opacity-70">{g.n}</span>
            </button>
          ))}
        </div>
        <div ref={list} onKeyDown={onKey} role="listbox" aria-label={t("Attack scenario")} className="-mx-1 max-h-[300px] space-y-3 overflow-y-auto px-1 pb-1 lg:max-h-[max(220px,calc(var(--vh)*100-306px))]">
          {groups.map((g) => (
            <div key={g.id} className="space-y-0.5">
              <p className="px-2 pb-1 pt-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">{t(g.label)}</p>
              {g.kinds.map((k) => {
                const Icon = scenarioIcon(k), e = scenarioExperience(k), on = k === selected;
                return (
                  <button key={k} type="button" role="option" aria-selected={on} data-kind={k} tabIndex={on || (at < 0 && visible[0] === k) ? 0 : -1} onClick={() => select(k)}
                    className={cn("group flex w-full items-center gap-2.5 rounded-lg px-2 py-2.5 text-left ease-ui", on ? "bg-primary/10 text-foreground ring-1 ring-primary/30" : "text-foreground/80 hover:bg-muted/70 hover:text-foreground")}>
                    <span className={cn("grid h-7 w-7 shrink-0 place-items-center rounded-md ease-ui", on ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground group-hover:text-foreground")}><Icon className="h-3.5 w-3.5" /></span>
                    <span className="min-w-0 flex-1 text-[13px] font-medium leading-snug">{t(scenarioDefinition(k).label)}
                    {on&&<span className="mt-1 block text-[11px] font-normal text-muted-foreground">{t(e.view==="sea"?"3D sea replay":"System diagram")} · {scenarioDefinition(k).components.length} {t("Systems")}</span>}
                  </span>
                    <span className="flex shrink-0 items-center gap-1 text-muted-foreground" aria-hidden>
                      {e.escalation && <GitBranch className="h-3 w-3" />}
                      {e.view === "sea" ? <Box className="h-3 w-3" /> : <Workflow className="h-3 w-3" />}
                    </span>
                  </button>
                );
              })}
            </div>
          ))}
          {!groups.length && <p className="px-2 py-6 text-center text-xs text-muted-foreground">{t("No scenario matches this search.")}</p>}
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-1 border-t px-1 pt-2 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1"><Box className="h-3 w-3" />{t("3D sea replay")}</span>
          <span className="inline-flex items-center gap-1"><Workflow className="h-3 w-3" />{t("System diagram")}</span>
          <span className="inline-flex items-center gap-1"><GitBranch className="h-3 w-3" />{t("Has a worst-case branch")}</span>
        </div>
      </aside>
      <div ref={panel} className="min-w-0 scroll-mt-20 space-y-4">
        {componentsLoading ? <div aria-busy className="h-[560px] animate-pulse rounded-md bg-muted" /> : <ScenarioPanel picks={[{ kind: selected, components: def.components, reasons: [] }]} name={name} dark={dark} webgl={webgl} defaultOpen eyebrow={t(scenarioGroup(selected).label)} />}
        <TrainingShelf key={selected} kind={selected}/>
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <span className="font-medium text-foreground/80">{t("Linked components")}</span>
          <span aria-hidden>·</span>
          {def.components.map((id) => <span key={id} className="rounded-full border bg-card px-2 py-0.5"><span className="font-mono">{id}</span> · {name(id)}</span>)}
        </div>
        <section className="card-surface overflow-hidden">
          <h3 className="flex items-center gap-2 border-b border-border/60 px-4 py-2.5 text-[13.5px] font-semibold"><Newspaper className="h-4 w-4 text-muted-foreground" />{t("News items this scenario illustrates")}<span className="rounded-full bg-muted px-2 py-px text-[11px] font-medium tabular-nums text-muted-foreground">{loading || readerLoading || error ? "…" : inNews.get(selected)?.length ?? 0}</span></h3>
          {error ? <p role="alert" className="p-4 text-sm text-destructive">{error.message}</p> : loading || readerLoading ? <div className="m-4 h-10 animate-pulse rounded-lg bg-muted" /> : (inNews.get(selected) ?? []).length === 0 ? <p className="px-4 py-3 text-xs text-muted-foreground">{t("No analysed news item matches this scenario yet.")}</p>
            : <ul className="divide-y text-[12.5px]">{(inNews.get(selected) ?? []).slice(0, 6).map((c) => (
              <li key={c.item.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-4 py-2.5">
                {(() => { const u = articleUrgency(c.item, newsKind(c.ext?.validated), c.ext?.validated, c.kev); return u.level !== "background" ? <UrgencyPill level={u.level} reasons={u.reasons} className="text-[10.5px]" /> : null; })()}
                <Link to="/news/$id" params={{ id: c.item.id }} className="min-w-0 flex-1 font-medium hover:text-primary hover:underline">{c.item.title}</Link>
                <span className="text-[11px] text-muted-foreground">{shortSource(c.source?.name)} · {new Date(c.date).toLocaleDateString(LOCALE[lang], { day: "numeric", month: "short" })}</span>
              </li>
            ))}</ul>}
          <p className="border-t px-4 py-2 text-[11px] text-muted-foreground">{t("Chosen by the same fixed rules that attach scenarios to news items; the scenario is still hypothetical for each of them.")}</p>
        </section>
      </div>
    </div>
  </div>;
}
