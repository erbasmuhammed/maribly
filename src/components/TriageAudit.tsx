import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Shuffle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { auditStats, countPassed, fetchAudits, fetchRejected } from "@/lib/triageAudit";
import { Mono, Section } from "@/components/Flag";
import { Button } from "@/components/ui/button";

const pct = (x: number | null) => (x === null ? "—" : `${(x * 100).toFixed(1)}%`);

/** Random sample of "not relevant" items for measuring triage recall. */
export function TriageAudit() {
  const qc = useQueryClient();
  const rejected = useQuery({ queryKey: ["triage_rejected"], queryFn: fetchRejected });
  const audits = useQuery({ queryKey: ["triage_audits"], queryFn: fetchAudits });
  const passed = useQuery({ queryKey: ["triage_passed"], queryFn: countPassed });
  const [size, setSize] = useState(20);
  const [seed, setSeed] = useState(() => Math.random());
  const audited = useMemo(() => new Set((audits.data ?? []).map((a) => a.item_id)), [audits.data]);
  const sample = useMemo(() => {
    const pool = (rejected.data ?? []).filter((i) => !audited.has(i.id));
    let s = seed;
    const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
    s = Math.floor(seed * 233280);
    return pool.map((i) => ({ i, k: rnd() })).sort((a, b) => a.k - b.k).slice(0, size).map((x) => x.i);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rejected.data, seed, size]);
  const [done, setDone] = useState<Set<string>>(new Set());
  const stats = auditStats(audits.data ?? [], rejected.data?.length ?? 0, passed.data ?? 0);

  async function judge(id: string, verdict: "correct_reject" | "false_negative") {
    const it = sample.find((x) => x.id === id);
    const { data: u } = await supabase.auth.getUser();
    const { error } = await supabase.from("triage_audits").upsert({ item_id: id, verdict, triage_score: it?.relevance ?? null, triage_reason: it?.relevance_reason ?? null, audited_by: u.user?.id ?? null });
    if (error) { toast.error(error.message); return; }
    if (verdict === "false_negative") {
      const r = await supabase.from("feed_items").update({ status: "relevant", error: null }).eq("id", id);
      if (r.error) { toast.error(r.error.message); return; }
    }
    setDone((d) => new Set(d).add(id));
    toast.success(verdict === "false_negative" ? "Labelled false negative — sent to the analysis queue" : "Marked correctly rejected");
    qc.invalidateQueries({ queryKey: ["triage_audits"] });
    if (verdict === "false_negative") qc.invalidateQueries({ queryKey: ["feed_items"] });
  }

  return (
    <Section title="Triage audit" count={stats.sampled}>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b p-3 text-xs">
        <span><strong>{stats.sampled}</strong> sampled</span>
        <span><strong>{stats.false_negatives}</strong> false negatives</span>
        <span title="passed / (passed + estimated false negatives among all rejected items)">Estimated triage recall <strong>{pct(stats.estimated_recall)}</strong></span>
        <span className="text-muted-foreground"><Mono>{stats.rejected_population}</Mono> rejected · <Mono>{stats.triage_passed}</Mono> passed</span>
        <label className="ml-auto flex items-center gap-1">Sample <input type="number" min={1} max={200} value={size} onChange={(e) => setSize(Math.max(1, Math.min(200, Number(e.target.value) || 20)))} className="h-7 w-14 rounded-md border bg-card px-2" /></label>
        <Button size="sm" variant="outline" onClick={() => { setSeed(Math.random()); setDone(new Set()); }}><Shuffle className="h-3.5 w-3.5" />New sample</Button>
      </div>
      <ul className="max-h-[32rem] divide-y overflow-auto text-xs">
        {sample.filter((i) => !done.has(i.id)).map((i) => (
          <li key={i.id} className="grid gap-2 p-3 md:grid-cols-[minmax(0,1fr)_auto]">
            <div className="min-w-0">
              <a href={i.url} target="_blank" rel="noreferrer" className="font-medium hover:underline">{i.title}</a>
              <div className="mt-1 text-muted-foreground">Score <Mono>{i.relevance?.toFixed(2) ?? "—"}</Mono> · {i.relevance_reason ?? "no reason"} · <span className="opacity-70">{i.triage_model}</span></div>
            </div>
            <div className="flex items-start gap-2">
              <Button size="sm" variant="outline" onClick={() => judge(i.id, "correct_reject")}>Correctly rejected</Button>
              <Button size="sm" variant="outline" onClick={() => judge(i.id, "false_negative")}>Should be relevant</Button>
            </div>
          </li>
        ))}
        {!sample.filter((i) => !done.has(i.id)).length && <li className="p-6 text-center text-muted-foreground">{rejected.isLoading ? "Loading…" : "Sample complete. Draw a new sample to continue."}</li>}
      </ul>
    </Section>
  );
}
