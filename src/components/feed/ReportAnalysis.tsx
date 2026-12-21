import { isMemberView } from "@/lib/accessMode";
import { readArticle } from "@/lib/memberView";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp, ExternalLink, Loader2, RefreshCw, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { runExtraction } from "@/lib/extract.functions";
import { myRole } from "@/lib/users.functions";
import { deleteReport, fetchComponents, type ExtractionRow, type Review } from "@/lib/data";
import { Badge, cveTone, EmptyState, Evidence, Mono, Skeleton, ttpTone } from "@/components/Flag";
import { ConfirmDelete } from "@/components/ConfirmDelete";
import { PipelineProgress } from "@/components/PipelineProgress";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { useNovelty } from "@/lib/useNovelty";
import { LinkedSystems, SourcePassages } from "./NewsSections";
import { sourceSpans } from "@/lib/newsReading";
import { noveltyFindings, reverifyEvidence, type Novelty } from "@/lib/analysis";
import { GapReviewList } from "@/components/GapReviewList";
import { ColorLegend } from "@/components/ColorLegend";
import { NoveltyBadge, NOVELTY_LABEL } from "@/components/Novelty";
import { Why } from "@/components/Why";
import { ReviewControl } from "@/components/ReviewControl";
import { whyComponent, whyGap, whyTechnique } from "@/lib/decision";
import { LOCALE, useI18n } from "@/lib/i18n";

const STATUS_LABEL: Record<string, string> = { VALID: "valid", NAME_MISMATCH: "name mismatch", NAME_MISSING: "name missing", NAME_UNVERIFIED: "name not checked", DEPRECATED: "deprecated", NOT_FOUND: "not found", BAD_FORMAT: "bad format", UNCHECKED: "unchecked" };
type Tab = "components" | "ttps" | "cves" | "review" | "propagation" | "context";

/** The full analysis of one report with evidence, mappings and controls for
 * review control. Shown as the "Full analysis" tab of a news item, and on /reports/:id for manual reports. */
export function ReportAnalysis({ reportId: id, existing, onDeleted }: { reportId: string; existing?: ExtractionRow | null | undefined; onDeleted: () => void }) {
  const { t, lang } = useI18n();
  const qc = useQueryClient();
  const run = useServerFn(runExtraction);
  const getRole = useServerFn(myRole);
  const role = useQuery({ queryKey: ["my-role"], queryFn: () => getRole() });
  const canEdit = !isMemberView() && role.data?.role === "owner";
  const [running, setRunning] = useState(false);
  const [activeEv, setActiveEv] = useState<number | null>(null);
  const report = useQuery({ queryKey: ["report", id], queryFn: async () => {
    if(isMemberView())return (await readArticle(id)).report;
    const r = await supabase.from("reports").select("*").eq("id", id).single(); if (r.error) throw r.error; return r.data; } });
  const ex = useQuery({ queryKey: ["extraction", id],
    // A placeholder never writes the feed projection into the detail cache or skips revalidation.
    placeholderData: () => existing?.report_id === id ? existing : undefined,
    queryFn: async () => {
    if(isMemberView())return (await readArticle(id)).extraction;
    const r = await supabase.from("extractions").select("id,report_id,model,created_at,updated_at,validated,propagation,app_version").eq("report_id", id).order("created_at", { ascending: false }).limit(1);
    if (r.error) throw r.error; return (r.data[0] ?? null) as unknown as ExtractionRow | null; } });
  const reviews = useQuery({ enabled: !isMemberView() && !!ex.data, queryKey: ["reviews", ex.data?.id], queryFn: async () => {
    const r = await supabase.from("expert_reviews").select("*").eq("extraction_id", ex.data!.id); if (r.error) throw r.error; return r.data as Review[]; } });
  const comps = useQuery({ queryKey: ["components"], queryFn: fetchComponents });
  const analystNote = useQuery({ enabled: !isMemberView(), queryKey: ["analyst-note", id], queryFn: async () => {
    const result = await supabase.from("report_analyst_notes").select("analyst_expectation").eq("report_id", id).maybeSingle();
    if (result.error) throw result.error;
    return result.data;
  } });
  const name = (cid: string) => comps.data?.find((c) => c.id === cid)?.name ?? cid;

  const e = ex.data; const v = useMemo(() => e && report.data ? reverifyEvidence(e.validated, report.data.content) : undefined, [e, report.data]);
  const nov = useNovelty();
  const [nf, setNf] = useState<Novelty | "ALL">("ALL");
  const findings = useMemo(() => (v && e && nov ? noveltyFindings(v, e.propagation, nov.idx, nov.resolve, nov.equiv, true) : []), [v, e, nov]);
  const evidences = useMemo(() => {
    if (!v) return [] as string[];
    const all = [...v.direct_components, ...v.ttps, ...v.cves, ...v.threat_actors, ...v.malware, ...v.affected_technologies]
      .filter((x) => x.evidence_verified).map((x) => x.evidence_text.trim());
    for (const tt of v.ttps.filter((x) => x.evidence_verified)) all.push(...(tt.evidence_sentences ?? []).map(text=>text.trim()));
    return [...new Set(all.filter(Boolean))];
  }, [v]);
  const passages = useMemo(() => report.data ? sourceSpans(report.data.content, evidences) : [], [report.data, evidences]);
  const order = useMemo(() => passages.flatMap(p => p.anchors), [passages]);
  // The extraction can list one part several times (one entry per quote); the page shows each part once.
  const parts = useMemo(() => {
    const m = new Map<string, NonNullable<typeof v>["direct_components"]>();
    for (const d of v?.direct_components ?? []) m.set(d.component_id, [...(m.get(d.component_id) ?? []), d]);
    return [...m.entries()].map(([cid, items]) => ({ id: cid, items, confidence: Math.max(...items.map((x) => x.confidence)), known: items.every((x) => x.component_known) }));
  }, [v]);
  const gapFindings = findings.filter((f) => f.novelty === "NEW_TO_MODEL" || f.novelty === "NEW_FOR_COMPONENT");
  const contextCount = v ? v.threat_actors.length + v.malware.length + v.affected_technologies.length : 0;
  const counts: Record<Tab, number> = { components: parts.length, ttps: v?.ttps.length ?? 0, cves: v?.cves.length ?? 0, review: gapFindings.length, propagation: e?.propagation.length ?? 0, context: contextCount };
  const firstTab: Tab = (["ttps", "cves", "components", "propagation", "context"] as const).find((k) => counts[k] > 0) ?? "components";
  const [tab, setTab] = useState<Tab | null>(null);
  useEffect(() => { setTab(null); setNf("ALL"); setActiveEv(null); }, [id]);
  const activeTab = tab ?? firstTab;

  function jump(id: string) {
    const el = document.getElementById(id);
    if (!el) return;
    el.focus({ preventScroll: true });
    el.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "start" });
  }
  function focusEvidence(text: string) {
    const idx = evidences.indexOf(text.trim());
    if (!order.includes(idx)) { toast.message(t("This evidence was not found verbatim in the report.")); return; }
    show(idx);
  }
  function show(idx: number) {
    setActiveEv(idx);
    requestAnimationFrame(() => jump(`ev-${idx}`));
  }
  const step = (dir: 1 | -1) => {
    if (!order.length) return;
    const at = activeEv === null ? -1 : order.indexOf(activeEv);
    const start = dir === 1 ? 0 : order.length - 1;
    show(order[at < 0 ? start : (at + dir + order.length) % order.length]!);
  };

  async function analyze() {
    setRunning(true);
    try { await run({ data: { reportId: id } }); toast.success(t("Analysis complete")); setTab(null); setNf("ALL"); setActiveEv(null); await qc.invalidateQueries(); }
    catch (err) { toast.error(err instanceof Error ? err.message : t("Analysis failed")); }
    finally { setRunning(false); }
  }
  async function remove() {
    try { await deleteReport(id); toast.success(t("Report deleted")); qc.invalidateQueries(); onDeleted(); }
    catch (err) { toast.error(err instanceof Error ? err.message : t("Delete failed")); }
  }

  if (report.isLoading || ex.isLoading) return <div className="space-y-5"><Skeleton className="h-8 w-2/3" /><Skeleton className="h-10" /><Skeleton className="h-48" /></div>;
  if (!report.data) return <EmptyState title={t("Report not found")}><Link to="/feed" className="text-primary">{t("Back to the news")}</Link></EmptyState>;
  const r = report.data;
  const rv = (type: string, key: string) => reviews.data?.find((x) => x.mapping_type === type && x.mapping_key === key);
  const review = (type: string, key: string, allowCorrect?: boolean) => canEdit && e
    ? <ReviewControl extraction={e} type={type} mkey={key} existing={rv(type, key)} comps={comps.data ?? []} onSaved={() => qc.invalidateQueries({ queryKey: ["reviews"] })} allowCorrect={allowCorrect} />
    : null;
  const flagged = v ? v.ttps.filter((x) => x.status !== "VALID").length + v.cves.filter((c) => c.status !== "VALID").length : 0;
  const truncated = /(…|\.\.\.)\s*$/.test(r.content);
  const verdict = !v ? null
    : counts.ttps === 0 && counts.cves === 0
      ? counts.components === 0 ? t("No ship part, attack technique or vulnerability was found in this text.")
        : t("Ship parts are named, but no attack technique or vulnerability is described, so nothing here counts as a threat finding.")
      : gapFindings.length > 0 ? !canEdit ? t("Findings outside the reference model · {n} · Read-only access",{n:gapFindings.length}) : t("Findings not yet in the reference threat model: {n}. Open “To review” to confirm or dismiss them.", { n: gapFindings.length })
      : t("Everything found here is already expected by the reference threat model.");
  const TABS: { key: Tab; label: string; hint: string }[] = [
    { key: "components", label: "Ship parts", hint: "Parts the article ties to the event, with a quote" },
    { key: "ttps", label: "Techniques", hint: "MITRE attack techniques, checked against the knowledge base" },
    { key: "cves", label: "CVEs", hint: "Vulnerability identifiers, checked against NVD" },
    { key: "review", label: "To review", hint: "Findings the reference threat model does not cover yet" },
    { key: "propagation", label: "Could be affected", hint: "Parts that depend on the named ones (from the ship design, not the article)" },
    { key: "context", label: "Context", hint: "Threat actors, malware and technologies named in the text" },
  ];

  return (
    <div className="analysis-reader space-y-3">
      {(e || canEdit) && <div className="flex flex-wrap items-center gap-2">
        {e?.model && <span className="inline-flex items-center gap-1.5 text-[11.5px] text-muted-foreground" title={e.model}>
          <Sparkles className="h-3.5 w-3.5" />{t("Analysed by {model} · {when}", { model: e.model.replace("anthropic/", "").replace(/\s*\(.*\)$/, ""), when: new Date(e.updated_at ?? e.created_at).toLocaleString(LOCALE[lang], { dateStyle: "medium", timeStyle: "short" }) })}
        </span>}
        {canEdit && <div className="ml-auto flex items-center gap-2">
          <ConfirmDelete title={r.title} onConfirm={remove} />
          <Button variant="ghost" size="sm" onClick={analyze} disabled={running}>
            {running ? <Loader2 className="h-4 w-4 animate-spin" /> : e ? <RefreshCw className="h-4 w-4" /> : <Sparkles className="h-4 w-4" />}
            {running ? t("Analysing…") : e ? t("Analyse again") : t("Analyse")}
          </Button>
        </div>}
      </div>}

      {r.date_flag && <details className="border-l-2 pl-3 text-sm"><summary className="cursor-pointer font-medium">{t("Date validation")}</summary><p className="mt-2 text-muted-foreground">{r.date_flag}</p></details>}
      {running && <PipelineProgress active done={false} />}
      {analystNote.data && <details className="border-l-2 pl-3 text-sm">
        <summary className="cursor-pointer font-medium">{t("Analyst note")}</summary>
        <p className="mt-3 font-medium text-muted-foreground">{t("Your note · never sent to the AI")}</p>
        <p className="mt-1 whitespace-pre-wrap">{analystNote.data.analyst_expectation}</p>
      </details>}

      {!e ? (
        <div className="card-surface"><EmptyState icon={<Sparkles className="h-5 w-5" />} title={t("Not analysed yet")}>
          {t("Run the analysis to find the attack techniques, vulnerabilities and parts of the ship in this report, checked against MITRE.")}
          {canEdit && <div className="mt-4"><Button size="sm" onClick={analyze} disabled={running}>{running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}{t("Analyse")}</Button></div>}
        </EmptyState></div>
      ) : v && <Tabs value={activeTab} onValueChange={(x) => setTab(x as Tab)} className="space-y-4">
        {verdict && <p className={cn("analysis-verdict", gapFindings.length > 0 && "needs-review")}>{verdict}{gapFindings.length > 0 && activeTab !== "review" && <> <button type="button" onClick={() => setTab("review")} className="font-medium text-primary hover:underline">{canEdit?t("Review now"):t("Inspect evidence")}</button></>}{flagged > 0 && <> <Badge tone="mismatch">{t("{n} flagged", { n: flagged })}</Badge> {t("identifiers could not be confirmed against MITRE or NVD.")}</>}</p>}
        <div id="analysis-findings" tabIndex={-1} className="analysis-nav">
          <TabsList className="reading-tabs" aria-label={t("Full analysis")}>
            {TABS.map((x) => (
              <TabsTrigger key={x.key} value={x.key} title={t(x.hint)}>
                {t(x.label)}
                <span className={cn("news-count", x.key === "review" && counts.review > 0 && "text-destructive")}>{counts[x.key]}</span>
              </TabsTrigger>
            ))}
          </TabsList>
          <button type="button" className="analysis-jump" onClick={()=>jump("analysis-source")}>{t("Report text")} ↓</button>
        </div>

        <div className="analysis-columns">
          <div className="min-w-0">
            <TabsContent value="components" className="mt-0 space-y-3">
              {parts.map((p) => (
                <Finding key={p.id}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-direct" />
                    <Link to="/component/$id" params={{ id: p.id }} className="text-lg font-semibold hover:text-primary hover:underline">{name(p.id)}</Link>
                    <Mono className="text-muted-foreground">{p.id}</Mono>
                    {p.confidence < 0.6 && <Badge tone="mismatch">{t("low confidence")}</Badge>}
                    {!p.known && <Badge tone="notfound">{t("unknown id")}</Badge>}
                    {p.items.length > 1 && <span className="text-[11px] text-muted-foreground">{t("{n} quotes", { n: p.items.length })}</span>}
                    <Confidence value={p.confidence} label={t("Model confidence")} />
                    <Why title={t("Why {id}?", { id: p.id })} lines={whyComponent(e, p.id)} />
                  </div>
                  {[...new Set(p.items.map((x) => x.rationale).filter(Boolean))].map((txt) => <p key={txt} className="mt-3 text-[15px] leading-relaxed text-foreground/90">{txt}</p>)}
                  {[...new Set(p.items.map((x) => x.evidence_text))].map((txt) => { const it = p.items.find((x) => x.evidence_text === txt)!; return <Evidence key={txt} text={txt} verified={it.evidence_verified} onClick={() => focusEvidence(txt)} />; })}
                  {findings.some((f) => f.component_id === p.id) && <div className="mt-2.5 flex flex-wrap gap-2">{dedupe(findings.filter((f) => f.component_id === p.id), (f) => `${f.ttp.framework}|${f.ttp.id}`).map((f) => <span key={`${f.ttp.framework}|${f.ttp.id}`} className="inline-flex flex-wrap items-center gap-2 text-xs"><Mono>{f.ttp.id}</Mono><NoveltyBadge n={f.novelty} />{nov && <Why title={t("Why this label?")} label="" lines={() => whyGap(f, { nov })} />}</span>)}</div>}
                  {review("direct_component", p.id, true)}
                </Finding>
              ))}
              {parts.length === 0 && <Empty title={t("No ship part named")}>{t("The text does not tie the event to a specific part of the reference ship.")}</Empty>}
              {parts.length > 0 && <Legend />}
            </TabsContent>

            <TabsContent value="ttps" className="mt-0 space-y-3">
              {v.ttps.length > 1 && findings.length > 0 && <div className="analysis-filters" role="group" aria-label={t("vs the reference threat model")}>
                {(["ALL", "ALREADY_MODELLED", "COVERED_BY_EQUIVALENT", "NEW_FOR_COMPONENT", "NEW_TO_MODEL"] as const).map((k) => {
                  const n = k === "ALL" ? findings.length : findings.filter((f) => f.novelty === k).length;
                  if (k !== "ALL" && !n && nf !== k) return null;
                  return <button key={k} type="button" aria-pressed={nf === k} onClick={() => setNf(k)}>{k === "ALL" ? t("All") : t(NOVELTY_LABEL[k])}<span className="news-count">{n}</span></button>;
                })}
              </div>}
              {v.ttps.filter((x) => nf === "ALL" || findings.some((f) => f.ttp.id === x.id && f.ttp.framework === x.framework && f.novelty === nf)).map((x) => { const tf = findings.filter((f) => f.ttp.id === x.id && f.ttp.framework === x.framework && (nf === "ALL" || f.novelty === nf)); const legacy = tf.find((f) => f.legacy_id)?.legacy_id; return (
                <Finding key={`${x.framework}|${x.id}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link to="/technique/$id" params={{ id: x.id }} search={{ framework: x.framework }} className="font-mono text-[12px] font-semibold hover:text-primary hover:underline">{x.id}</Link>
                    <h3 className="text-lg font-semibold">{x.official_name ?? x.name}</h3>
                    {legacy && <span className="text-[11px] text-muted-foreground">({t("threat model id {id}", { id: legacy })})</span>}
                    <Badge tone="neutral">{x.framework}</Badge>
                    <Badge tone={ttpTone(x.status)}>{t(STATUS_LABEL[x.status ?? ""] ?? "unvalidated")}</Badge>
                    <Badge tone={x.mapping_type === "explicit" ? "info" : "inferred"} title={x.mapping_type === "explicit" ? t("The article states this technique") : t("Inferred by the AI from what the article describes")}>{x.mapping_type === "explicit" ? t("stated") : x.mapping_type ? t("inferred") : "—"}</Badge>
                    <span className="ml-auto"><Why title={t("Why {id}?", { id: x.id })} lines={whyTechnique(x)} /></span>
                  </div>
                  {x.ics_equivalent_id && <p className="mt-1 text-[11px] text-muted-foreground" title={t("Proposed by the AI. It is shown for review and is never used to decide baseline coverage.")}>{t("ICS equivalent proposed by the AI")} <Mono className="text-[11px]">{x.ics_equivalent_id}</Mono></p>}
                  {x.status === "NAME_MISMATCH" && <p className="mt-1 text-[11px] text-mismatch-foreground">{t("AI named it “{name}”; the official name is shown above.", { name: x.name })}</p>}
                  {x.status === "DEPRECATED" && <p className="mt-1 text-[11px] text-mismatch-foreground">{t("Revoked or deprecated in the current knowledge base.")}{x.replaced_by ? <> {t("Replaced by")} <Mono className="text-[11px] font-semibold">{x.replaced_by}</Mono>.</> : ""}</p>}
                  {x.status === "NOT_FOUND" && <p className="mt-1 text-[11px] text-destructive">{t("ID not found in the synced knowledge base (AI name: “{name}”).", { name: x.name })}</p>}
                  {!!x.official_tactics?.length && <p className="mt-1 text-[11px] text-muted-foreground">{t("Tactics")}: {x.official_tactics.join(", ")}</p>}
                  {x.rationale && <p className="mt-3 text-[15px] leading-relaxed text-foreground/90">{x.rationale}</p>}
                  {(x.evidence_sentences ?? [x.evidence_text]).map((text) => <Evidence key={text} text={text} verified={x.evidence_verified} onClick={() => focusEvidence(text)} />)}
                  {tf.length > 0 && (
                    <div className="mt-3 divide-y text-[13px]">
                      {dedupe(tf, (f) => f.component_id).map((f) => (
                        <div key={f.component_id} className="flex flex-wrap items-center gap-2 py-2">
                          <span className="h-1.5 w-1.5 rounded-full bg-direct" />
                          <Mono className="text-[11px] text-muted-foreground">{f.component_id}</Mono>
                          <span className="min-w-0 grow">{name(f.component_id)}</span>
                          {f.low_confidence && <Badge tone="mismatch">{t("low confidence")}</Badge>}
                          <NoveltyBadge n={f.novelty} />
                          {nov && <Why title={t("Why this label?")} lines={() => whyGap(f, { nov })} />}
                          {f.covered_by && <span>{t("covered by")} <Mono className="text-[11px] font-semibold">{f.covered_by}</Mono></span>}
                          {f.known && <span className="text-muted-foreground">{f.known.consequence} · {t("risk")} <Mono className="text-[11px]">{f.known.max_residual_risk?.toFixed(2) ?? "—"}</Mono></span>}
                        </div>
                      ))}
                    </div>
                  )}
                  {review("ttp", `${x.framework}|${x.id}`)}
                </Finding>
              ); })}
              {v.ttps.length === 0 && <Empty title={t("No attack technique found")}>{t("The text does not describe how an attack was carried out. This is normal for policy, market or opinion articles.")}</Empty>}
              {v.ttps.length > 0 && <Legend />}
            </TabsContent>

            <TabsContent value="cves" className="mt-0 space-y-3">
              {v.cves.map((c) => (
                <Finding key={c.id}>
                  <div className="flex flex-wrap items-center gap-2">
                    <a href={`https://nvd.nist.gov/vuln/detail/${c.id}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-[12px] font-semibold hover:text-primary">{c.id}<ExternalLink className="h-3 w-3" /></a>
                    <Badge tone={cveTone(c.status)}>{t(STATUS_LABEL[c.status ?? ""] ?? (c.id_valid ? "format ok" : "unvalidated"))}</Badge>
                  </div>
                  {c.nvd_description && <p className="mt-1.5 text-xs text-muted-foreground">{c.nvd_description}</p>}
                  <Evidence text={c.evidence_text} verified={c.evidence_verified} onClick={() => focusEvidence(c.evidence_text)} />
                  {review("cve", c.id)}
                </Finding>
              ))}
              {v.cves.length === 0 && <Empty title={t("No CVEs extracted")}>{t("The text names no vulnerability identifier (CVE).")}</Empty>}
            </TabsContent>

            <TabsContent value="review" className="mt-0">
              {gapFindings.length === 0
                ? <Empty title={t("Nothing to review")}>{t("Every technique found here is already expected by the reference threat model, or nothing was found.")}</Empty>
                : <GapReviewList findings={gapFindings.map((f) => { const decisions = (reviews.data ?? []).filter((x) => (x.mapping_type === "ttp" && x.mapping_key === `${f.ttp.framework}|${f.ttp.id}`) || (x.mapping_type === "direct_component" && x.mapping_key === f.component_id)); return { ...f, report: r, extraction_id: e.id, review: decisions.some((x) => x.decision === "reject") ? "reject" : ["ttp", "direct_component"].every((type) => decisions.some((x) => x.mapping_type === type && x.decision === "accept")) ? "accept" : "pending" }; })} names={Object.fromEntries((comps.data ?? []).map((c) => [c.id, c.name]))} reviews={reviews.data ?? []} />}
            </TabsContent>

            <TabsContent value="propagation" className="mt-0 space-y-3">
              <LinkedSystems paths={e.propagation} name={name} showing={false}
                review={canEdit ? cid => e.propagation.some(p=>p.component_id===cid)
                  ? <div className="system-review">{review("downstream_component", cid)}</div> : null : undefined} />
              {e.propagation.length === 0 && <Empty title={t("No potentially affected components")} />}
            </TabsContent>

            <TabsContent value="context" className="mt-0 space-y-3">
              {([["threat_actors", "Threat actors"], ["malware", "Malware"], ["affected_technologies", "Affected technologies"]] as const).map(([k, label]) => (
                <section key={k} className="analysis-finding">
                  <h3 className="text-base font-semibold">{t(label)} <span className="news-count">{v[k].length}</span></h3>
                  {v[k].length === 0 ? <p className="py-3 text-sm text-muted-foreground">{t("None named.")}</p> : (
                    <div className="divide-y">{v[k].map((x, i) => (
                      <div key={i} className="py-2.5"><span className="font-medium">{x.name}</span>
                        <Evidence text={x.evidence_text} verified={x.evidence_verified} onClick={() => focusEvidence(x.evidence_text)} /></div>
                    ))}</div>
                  )}
                </section>
              ))}
            </TabsContent>
          </div>
          <section id="analysis-source" tabIndex={-1} aria-labelledby="analysis-source-heading">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 id="analysis-source-heading" className="text-lg font-semibold">{t("Report text")}</h3>
              <button type="button" className="analysis-jump" onClick={()=>jump("analysis-findings")}>↑ {t("Full analysis")}</button>
              {order.length > 0 && <div className="flex items-center gap-1 text-xs text-muted-foreground">
                <span aria-live="polite">{activeEv !== null && order.includes(activeEv)
                  ? `${order.indexOf(activeEv)+1} / ${order.length}`
                  : t("{n} quotes used as evidence", { n: order.length })}</span>
                <button type="button" onClick={() => step(-1)} aria-label={t("Previous quote")} title={t("Previous quote")} className="grid size-9 place-items-center rounded-md ease-ui hover:bg-muted"><ChevronUp className="h-3.5 w-3.5" /></button>
                <button type="button" onClick={() => step(1)} aria-label={t("Next quote")} title={t("Next quote")} className="grid size-9 place-items-center rounded-md ease-ui hover:bg-muted"><ChevronDown className="h-3.5 w-3.5" /></button>
              </div>}
            </div>
            <div className="analysis-passages">
              <SourcePassages parts={passages} active={activeEv} prefix="ev-"/>
            </div>
            {truncated && <p className="mt-4 text-xs leading-relaxed text-muted-foreground">{t("Only the publisher's short text was collected; the analysis covers this text, not the full article.")}</p>}
          </section>
        </div>
      </Tabs>}
    </div>
  );
}

function dedupe<T>(xs: T[], key: (x: T) => string): T[] {
  const seen = new Set<string>();
  return xs.filter((x) => { const k = key(x); if (seen.has(k)) return false; seen.add(k); return true; });
}

const Finding = ({ children }: { children: ReactNode }) => <section className="analysis-finding">{children}</section>;
const Empty = ({ title, children }: { title: string; children?: ReactNode }) => <EmptyState title={title}>{children}</EmptyState>;

function Legend() {
  const t = useI18n().t;
  return <details className="group rounded-lg px-1 text-xs text-muted-foreground"><summary className="cursor-pointer list-none py-1 hover:text-foreground">{t("What do the colours mean?")}</summary><div className="pt-2"><ColorLegend /></div></details>;
}

function Confidence({ value, label }: { value: number; label: string }) {
  return (
    <span className="ml-auto flex items-center gap-1.5" title={label}>
      <span className="h-1.5 w-14 overflow-hidden rounded-full bg-muted"><span className="block h-full bg-direct" style={{ width: `${Math.round(value * 100)}%` }} /></span>
      <Mono className="text-[11px] text-muted-foreground">{value.toFixed(2)}</Mono>
    </span>
  );
}
