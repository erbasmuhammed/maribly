import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/PageHeader";
import { PageGuide } from "@/components/PageGuide";
import { OwnerOnly } from "@/components/OwnerOnly";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Download } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Section, Mono, Skeleton } from "@/components/Flag";
import { LatencyPanel } from "@/components/FeedDigest";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { download } from "@/lib/download";
import { shortSource } from "@/lib/plain";
import { csvCell } from "@/lib/csvSafe";
import { useT } from "@/lib/i18n";
import { evaluationPages } from "@/lib/evaluationPaging";
import { evaluateGold, type EvaluationItem, type EvaluationExtraction, type Gold, type Prf } from "@/lib/evaluation";

export const Route = createFileRoute("/_authenticated/evaluation")({
  head: () => ({
    meta: [
      { title: "Evaluation (gold set) — Maribly" },
      { name: "description", content: "Label a gold set and compare pipeline precision, recall and F1 with a keyword-only baseline." },
      { property: "og:title", content: "Evaluation (gold set) — Maribly" },
      { property: "og:description", content: "Precision, recall and F1 for triage, component mapping and technique extraction." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: EvaluationPage,
});

const PAGE = 60;
type Scope = "all" | "analysed" | "rejected";
async function loadTitles(scope: Scope, title: string, after: string) {
  let query = supabase.from("feed_items").select("id,title,url,status,feed_sources(name)").neq("status", "duplicate");
  if (after) query = query.gt("id", after);
  if (scope === "analysed") query = query.not("report_id", "is", null);
  if (scope === "rejected") query = query.in("status", ["not_relevant", "prefilter_rejected"]);
  if (title) query = query.ilike("title", `%${title.replace(/[\\%_]/g, "\\$&")}%`);
  const { data, error } = await query.order("id").limit(PAGE + 1);
  if (error) throw new Error(error.message);
  return { rows: data.slice(0, PAGE), more: data.length > PAGE };
}

const fmt = (v: number | null) => (v === null ? "—" : v.toFixed(2));
const list = (s: string) => s.split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean);

// Metrics always use every label, independently of the current list, search and page.
async function loadResults() {
  const labels = await evaluationPages((from, to) => supabase.from("eval_labels").select("item_id,relevant,components,techniques").order("item_id").range(from, to));
  const items: EvaluationItem[] = [];
  const ext: EvaluationExtraction[] = [];
  if (!labels.length) return { labels, items, ext, comps: [], kb: [] };
  // Bound both URL size and the amount of article text requested at once.
  for (let i = 0; i < labels.length; i += 40) {
    const ids = labels.slice(i, i + 40).map(l => l.item_id);
    const { data, error } = await supabase.from("feed_items").select("id,title,summary,content,status,triage_model,triage_criterion,report_id").in("id", ids).neq("status", "duplicate");
    if (error) throw new Error(error.message);
    items.push(...data);
  }
  const reports = [...new Set(items.flatMap(i => i.report_id ? [i.report_id] : []))];
  for (let i = 0; i < reports.length; i += 40) {
    const ids = reports.slice(i, i + 40);
    const versions = await evaluationPages((from, to) => supabase.from("extractions").select("report_id,validated,created_at").in("report_id", ids).order("created_at", { ascending: false }).order("id").range(from, to), 100);
    ext.push(...versions as unknown as EvaluationExtraction[]);
  }
  const [comps, techniques] = await Promise.all([
    evaluationPages((from, to) => supabase.from("components").select("id,name,short_name").order("id").range(from, to)),
    evaluationPages((from, to) => supabase.from("kb_techniques").select("technique_id,name").eq("deprecated", false).order("framework").order("technique_id").range(from, to)),
  ]);
  return { items, ext, comps, labels, kb: techniques.map((k) => ({ id: k.technique_id, name: k.name })) };
}

function EvaluationPage() {
  return <OwnerOnly><EvaluationPageInner /></OwnerOnly>;
}

function EvaluationPageInner() {
  const qc = useQueryClient();
  const tr = useT();
  const [scope, setScope] = useState<"analysed" | "rejected" | "all">("all");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  const [blind, setBlind] = useState(true);
  const [term, setTerm] = useState("");
  const [cursors, setCursors] = useState<string[]>([]);
  useEffect(() => {
    const timer = setTimeout(() => { setTerm(search.trim()); setCursors([]); setOpen(null); }, 300);
    return () => clearTimeout(timer);
  }, [search]);
  const after = cursors.at(-1) ?? "";
  const filter = blind ? "all" : scope;
  const page = useQuery({ queryKey: ["evaluation-titles", filter, term, after], queryFn: () => loadTitles(filter, term, after) });
  const q = useQuery({ queryKey: ["evaluation"], queryFn: loadResults, enabled: !blind });
  const m = useMemo(() => q.data ? evaluateGold(q.data.items, q.data.ext, q.data.labels, q.data.comps, q.data.kb) : null, [q.data]);

  const labelMap = new Map((q.data?.labels ?? []).map((l) => [l.item_id, l]));
  const shown = page.data?.rows ?? [];

  async function save(id: string, g: Omit<Gold, "item_id">) {
    const { data: u } = await supabase.auth.getUser();
    const { error } = await (blind ? supabase.from("eval_labels").insert({ item_id: id, ...g, labeled_by: u.user?.id ?? null, labeled_at: new Date().toISOString() }) : supabase.from("eval_labels").upsert({ item_id: id, ...g, labeled_by: u.user?.id ?? null, labeled_at: new Date().toISOString() }));
    if (error) { toast.error(error.code === "23505" ? tr("A label already exists. Show results to edit it.") : error.message); return; }
    toast.success("Gold label saved"); setOpen(null); qc.invalidateQueries({ queryKey: ["evaluation"] });
  }
  async function remove(id: string) {
    const { error } = await supabase.from("eval_labels").delete().eq("item_id", id);
    if (error) toast.error(error.message); else qc.invalidateQueries({ queryKey: ["evaluation"] });
  }

  const exportCsv = () => {
    if (!m) return;
    const cols = ["task", "system", "n_items", "tp", "fp", "fn", "precision", "recall", "f1"];
    const out = m.rows.flatMap((r) => (["pipeline", "keyword_baseline"] as const).map((s) => { const p: Prf = s === "pipeline" ? r.pipeline : r.baseline; return [r.task, s, p.n, p.tp, p.fp, p.fn, p.precision, p.recall, p.f1]; }));
    download("evaluation.csv", [cols.join(","), ...out.map((r) => r.map(csvCell).join(","))].join("\n"), "text/csv");
  };

  return (
    <div className="page-wide space-y-6">
      <PageHeader eyebrow="Owner tools" title="Evaluation" description="How accurate Maribly is, measured against your own labels and compared with simple keyword matching."
        actions={<Button size="sm" variant="outline" onClick={() => { setCursors([]); setOpen(null); setBlind(!blind); }}>{blind ? "Show predictions and results" : "Hide predictions for blind labelling"}</Button>} />
      {blind&&<ol className="grid gap-2 text-sm sm:grid-cols-3">
        {[tr("Read the original source"),tr("Decide relevance independently"),tr("Label only supported systems and techniques")].map((s,i)=><li className="card-surface flex items-center gap-3 p-3" key={s}><b className="text-primary">0{i+1}</b>{s}</li>)}
      </ol>}
      <PageGuide id="evaluation" steps={["Label items yourself from the original source: is it relevant, which parts of the ship, which techniques.", "Maribly’s answers are scored against your labels, next to simple keyword matching.", "Once enough items are labelled, freeze the run and export the results."]} note="Only you see this page. Labels never come from the AI." />
      <details className="text-[12.5px] text-muted-foreground"><summary className="cursor-pointer text-primary">Method</summary>Component and technique scores are micro-averaged over (item, id) pairs; component confidence must be at least 0.6. Rejected items and missing extractions count as empty predictions, and analysed-only scores are reported separately. Freeze a completed run before reporting results.</details>
      {!blind && q.error && <p role="alert" className="text-sm text-destructive">Evaluation could not load: {q.error.message}</p>}
      {blind && <p className="text-xs text-muted-foreground">Predictions, results and saved labels are hidden. Label using the original source. For a frozen offline blind test, follow the evaluation protocol.</p>}
      {!blind && <Section title="Results" count={m?.labelled ?? 0} action={<Button size="sm" variant="outline" onClick={exportCsv} disabled={!m?.labelled}><Download className="h-3.5 w-3.5" />CSV</Button>}>
        <table className="w-full text-xs">
          <thead><tr className="text-left text-muted-foreground"><th className="p-2">Task</th><th className="p-2">System</th><th className="p-2">n items</th><th className="p-2">TP / FP / FN</th><th className="p-2">Precision</th><th className="p-2">Recall</th><th className="p-2">F1</th></tr></thead>
          <tbody>{q.isLoading && <tr><td colSpan={8} className="p-3"><Skeleton className="h-24" /></td></tr>}{(m?.rows ?? []).flatMap((r) => [["Maribly", r.pipeline], ["Keyword matching only", r.baseline]].map(([s, p], k) => { const x = p as Prf; return (
            <tr key={r.task + k} className={k === 0 ? "border-t" : ""}><td className="p-2 font-medium">{k === 0 ? r.task : ""}</td><td className="p-2">{s as string}</td><td className="p-2 tabular-nums">n = {x.n}</td><td className="p-2 tabular-nums">{x.tp} / {x.fp} / {x.fn}</td><td className="p-2 tabular-nums">{fmt(x.precision)}</td><td className="p-2 tabular-nums">{fmt(x.recall)}</td><td className="p-2 tabular-nums">{fmt(x.f1)}</td></tr>
          ); }))}</tbody>
        </table>
        {m && !m.labelled && <p className="border-t p-3 text-center text-xs text-muted-foreground">No gold labels yet. Label items below.</p>}
        {m && <p className="border-t p-3 text-xs text-muted-foreground">Matched labels: {m.matched}; unavailable items: {m.missingItems}; automatic items without a triage decision: {m.abstentions}; items without a validated extraction: {m.missingOutputs}. Manual items are excluded from triage scores. Unavailable items cannot be scored; recover them before reporting a complete test.</p>}
      </Section>}

      {!blind && <LatencyPanel />}

      <Section title="Label items">
        <p className="p-3 text-xs text-muted-foreground">At most 60 matching items are shown. Search by title to locate another item. All loaded labels are included in metrics.</p>
        <div className="flex flex-wrap gap-2 border-b p-3 text-xs">
          {!blind && (["analysed", "rejected", "all"] as const).map((s) => <Button key={s} size="sm" variant={scope === s ? "default" : "outline"} onClick={() => { setCursors([]); setOpen(null); setScope(s); }}>{s === "analysed" ? "Analysed items" : s === "rejected" ? "Rejected by triage/filter" : "All"}</Button>)}
          <Input value={search} onChange={(e) => setSearch(e.target.value)} aria-label={tr("Search titles")} placeholder={tr("Search titles")} className="h-8 max-w-xs" />
        </div>
        {page.error && <p role="alert" className="p-3 text-destructive">{page.error.message}</p>}
        {page.isLoading && <div className="space-y-2 p-3">{[0, 1, 2, 3, 4, 5].map((k) => <Skeleton key={k} className="h-12" />)}</div>}
        <ul className="divide-y text-xs">
          {shown.map((i) => { const g = blind ? undefined : labelMap.get(i.id); return (
            <li key={i.id} className="p-3">
              <div className="flex flex-wrap items-start gap-3">
                <div className="min-w-0 flex-1"><a href={i.url} target="_blank" rel="noreferrer" className="font-medium hover:underline">{i.title}</a><div className="text-muted-foreground">{shortSource(i.feed_sources?.name)}{!blind && <> · pipeline: {i.status}</>}</div></div>
                {g && !blind && <span className="text-primary">Gold: {g.relevant ? "relevant" : "not relevant"}{g.components.length ? ` · ${g.components.join(", ")}` : ""}{g.techniques.length ? ` · ${g.techniques.join(", ")}` : ""}</span>}
                <Button size="sm" variant="outline" onClick={() => setOpen(open === i.id ? null : i.id)}>{g ? "Edit label" : "Label"}</Button>
                {g && <Button size="sm" variant="ghost" onClick={() => remove(i.id)}>Remove</Button>}
              </div>
              {open === i.id && <LabelForm key={`${i.id}-${blind}`} initial={blind ? undefined : g} onSave={(v) => save(i.id, v)} />}
            </li>
          ); })}
          {page.data && !shown.length && <li className="p-6 text-center text-muted-foreground">No items in this view.</li>}
        </ul>
        <div className="flex items-center justify-end gap-3 p-3">
          <Button size="sm" variant="outline" disabled={!cursors.length} onClick={() => { setOpen(null); setCursors(c => c.slice(0,-1)); }}>{tr("Previous page")}</Button>
          <span className="text-sm">{cursors.length + 1}</span>
          <Button size="sm" variant="outline" disabled={!page.data?.more} onClick={() => { setOpen(null); setCursors(c => [...c, shown[shown.length - 1]!.id]); }}>{tr("Next page")}</Button>
        </div>
      </Section>
    </div>
  );
}

function LabelForm({ initial, onSave }: { initial?: Gold | undefined; onSave: (g: Omit<Gold, "item_id">) => void }) {
  const [rel, setRel] = useState<boolean | null>(initial?.relevant ?? null);
  const [c, setC] = useState((initial?.components ?? []).join(", "));
  const [t, setT] = useState((initial?.techniques ?? []).join(", "));
  return (
    <div className="mt-3 grid gap-2 rounded-md border bg-muted/30 p-3 md:grid-cols-[auto_1fr_1fr_auto] md:items-end">
      <div className="flex gap-2"><span className="self-center">Relevant?</span><Button size="sm" variant={rel === true ? "default" : "outline"} onClick={() => setRel(true)}>Yes</Button><Button size="sm" variant={rel === false ? "default" : "outline"} onClick={() => setRel(false)}>No</Button></div>
      <label className="space-y-1"><span>Correct components (ids, comma-separated)</span><Input value={c} onChange={(e) => setC(e.target.value)} placeholder="1.3.4, 1.3.2" disabled={rel === false} /></label>
      <label className="space-y-1"><span>Correct techniques (ids)</span><Input value={t} onChange={(e) => setT(e.target.value)} placeholder="T0830, T0814" disabled={rel === false} /></label>
      <Button size="sm" disabled={rel === null} onClick={() => onSave({ relevant: !!rel, components: rel ? list(c) : [], techniques: rel ? list(t).map((x) => x.toUpperCase()) : [] })}>Save</Button>
      <p className="text-[11px] text-muted-foreground md:col-span-4">Ids: <Mono>1.3.4</Mono>, <Mono>T0830</Mono>, <Mono>AML.T0043</Mono>.</p>
    </div>
  );
}
