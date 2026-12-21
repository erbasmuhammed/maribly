import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ExternalLink } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Section } from "@/components/Flag";
import { Button } from "@/components/ui/button";

type Row = { id: string; title: string; url: string; relevance_reason: string | null; matched_terms: string[] | null; feed_sources: { name: string } | null };

/** Recall audit for the keyword pre-filter (maritime + cyber filter): the random 5% sample of filtered items, labelled only by the analyst. */
export function PrefilterAudit() {
  const qc = useQueryClient();
  const items = useQuery({ queryKey: ["prefilter_sample"], queryFn: async () => {
    const r = await supabase.from("feed_items").select("id,title,url,relevance_reason,matched_terms,feed_sources(name)").eq("prefilter_audit", true).order("fetched_at", { ascending: false }).limit(500);
    if (r.error) throw new Error(r.error.message);
    return r.data as unknown as Row[];
  } });
  const labels = useQuery({ queryKey: ["prefilter_audits"], queryFn: async () => {
    const r = await supabase.from("triage_audits").select("item_id,verdict").eq("stage", "prefilter");
    if (r.error) throw new Error(r.error.message);
    return r.data;
  } });
  const done = new Map((labels.data ?? []).map((l) => [l.item_id, l.verdict]));
  const n = done.size, missed = [...done.values()].filter((v) => v === "false_negative").length;

  async function judge(it: Row, verdict: "correct_reject" | "false_negative") {
    const { data: u } = await supabase.auth.getUser();
    const { error } = await supabase.from("triage_audits").upsert({ item_id: it.id, verdict, stage: "prefilter", triage_score: null, triage_reason: it.relevance_reason, audited_by: u.user?.id ?? null });
    if (error) { toast.error(error.message); return; }
    if (verdict === "false_negative") {
      const r = await supabase.from("feed_items").update({ status: "queued", keyword_score: 0.5, triaged_at: null, triage_model: null }).eq("id", it.id);
      if (r.error) { toast.error(r.error.message); return; }
    }
    toast.success(verdict === "false_negative" ? "Sent to AI triage" : "Marked correctly filtered");
    qc.invalidateQueries({ queryKey: ["prefilter_audits"] });
  }

  return (
    <Section title="Audit filtered items" count={items.data?.length ?? 0}>
      <div className="flex flex-wrap gap-x-6 gap-y-1 border-b p-3 text-xs">
        <span>Missed rate: <strong>{n ? `${((missed / n) * 100).toFixed(1)}%` : "—"}</strong> <span className="text-muted-foreground">({missed} of n = {n} labelled)</span></span>
        <span className="text-muted-foreground">Random 5% sample of items removed by the keyword pre-filter. Labels come only from you.</span>
      </div>
      <ul className="max-h-[480px] divide-y overflow-y-auto text-xs">
        {(items.data ?? []).map((it) => {
          const v = done.get(it.id);
          return (
            <li key={it.id} className="flex flex-wrap items-start gap-3 p-3">
              <div className="min-w-0 flex-1">
                <a href={it.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium hover:underline">{it.title}<ExternalLink className="h-3 w-3" /></a>
                <div className="text-muted-foreground">{it.feed_sources?.name ?? "—"} · {it.relevance_reason}</div>
              </div>
              {v ? <span className={v === "false_negative" ? "text-destructive" : "text-primary"}>{v === "false_negative" ? "Should have passed" : "Correctly filtered"}</span> : (
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => judge(it, "correct_reject")}>Correctly filtered</Button>
                  <Button size="sm" variant="outline" onClick={() => judge(it, "false_negative")}>Should have passed</Button>
                </div>
              )}
            </li>
          );
        })}
        {items.data && !items.data.length && <li className="p-6 text-center text-muted-foreground">No sampled items yet.</li>}
      </ul>
    </Section>
  );
}
