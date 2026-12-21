import { supabase } from "@/integrations/supabase/client";

export type AuditRow = { item_id: string; verdict: "correct_reject" | "false_negative"; triage_score: number | null; triage_reason: string | null; audited_at: string };
export type RejectedItem = { id: string; title: string; url: string; relevance: number | null; relevance_reason: string | null; triage_model: string | null; ai_summary: string | null; published_at: string | null; fetched_at: string };

export async function fetchAudits() {
  const r = await supabase.from("triage_audits").select("item_id,verdict,triage_score,triage_reason,audited_at").eq("stage", "ai");
  if (r.error) throw new Error(r.error.message);
  return r.data as AuditRow[];
}
export async function fetchRejected() {
  const out: RejectedItem[] = [];
  for (let from = 0; from < 10000; from += 1000) {
    const r = await supabase.from("feed_items").select("id,title,url,relevance,relevance_reason,triage_model,ai_summary,published_at,fetched_at").eq("status", "not_relevant").range(from, from + 999);
    if (r.error) throw new Error(r.error.message);
    out.push(...(r.data as RejectedItem[])); if (r.data.length < 1000) break;
  }
  return out;
}
/** Items the triage step let through (excluding manual imports, KB notices and duplicates). */
export async function countPassed() {
  const r = await supabase.from("feed_items").select("id, feed_sources!inner(kind)", { count: "exact", head: true })
    .in("status", ["relevant", "extracting", "done", "failed"]).not("triage_model", "is", null).neq("triage_model", "manual").not("feed_sources.kind", "in", "(manual,kb)");
  return r.count ?? 0;
}

/** Estimated recall = passed / (passed + estimated false negatives among all rejected items). Audited false negatives are already back in the queue, so they are counted once. */
export function auditStats(audits: AuditRow[], rejectedRemaining: number, passed: number) {
  const sampled = audits.length, fn = audits.filter((a) => a.verdict === "false_negative").length;
  const population = rejectedRemaining + fn; // false negatives were moved out of "not relevant"
  const fnRate = sampled ? fn / sampled : null;
  const estFn = fnRate === null ? null : fnRate * population;
  const truePassed = Math.max(0, passed - fn);
  const recall = estFn === null || truePassed + estFn === 0 ? null : truePassed / (truePassed + estFn);
  return { sampled, false_negatives: fn, correctly_rejected: sampled - fn, rejected_population: population, false_negative_rate: fnRate, estimated_false_negatives: estFn, triage_passed: truePassed, estimated_recall: recall };
}
