import { supabase } from "@/integrations/supabase/client";
import { fetchExtractions, fetchKbSync, fetchKnownThreats, fetchReviews, latestByReport } from "./data";
import { baselineFingerprint, researchBaseline } from "./provenance";
import { fetchAllFeedItems, fetchSources } from "./feedData";
import { download } from "./download";
import { integrationLag, lagStats, liveness } from "./feed";
import { fetchBoards, fetchBoardItems } from "./feedStore";

import { auditStats, countPassed, fetchAudits } from "./triageAudit";
import { csvCell } from "@/lib/csvSafe";

/** Freezes all feed items with their outputs and expert reviews into a versioned snapshot (stored + downloaded). Analyst notes are never included. */
export async function createSnapshot() {
  const [items, sources, ex, reviews, boards, boardItems] = await Promise.all([fetchAllFeedItems(), fetchSources(), fetchExtractions(), fetchReviews(), fetchBoards(), fetchBoardItems()]);
  const [audits, passed] = await Promise.all([fetchAudits(), countPassed()]);
  const [known, kbSync] = await Promise.all([fetchKnownThreats(), fetchKbSync()]);
  // Which baseline and knowledge-base versions this snapshot was taken against.
  const provenance = { baseline_working: baselineFingerprint(known), baseline_research: baselineFingerprint(researchBaseline(known)), kb_sync: kbSync };
  const latest = latestByReport(ex);
  const src = new Map(sources.map((s) => [s.id, s]));
  const rows = items.filter((i) => i.status !== "duplicate").map((i) => {
    const e = i.report_id ? latest.get(i.report_id) : undefined;
    return {
      item_id: i.id, source: src.get(i.source_id)?.name ?? null, source_kind: src.get(i.source_id)?.kind ?? null, content_policy: src.get(i.source_id)?.content_policy ?? null,
      url: i.url, title: i.title, published_at: i.published_at, fetched_at: i.fetched_at, triaged_at: i.triaged_at, processed_at: i.processed_at, processing_ms: i.processing_ms,
      publication_to_integration_hours: integrationLag(i, src.get(i.source_id)?.kind), integration: src.get(i.source_id)?.kind === "manual" ? "manual import" : "feed", integrated_at: i.integrated_at, live_status: liveness(i, src.get(i.source_id)), source_monitoring_started_at: src.get(i.source_id)?.monitoring_started_at ?? null,
      status: i.status, keyword_score: i.keyword_score, triage_score: i.relevance, triage_reason: i.relevance_reason, triage_model: i.triage_model,
      extraction_model: i.extraction_model, prompt_version: i.prompt_version, extraction_version: (e as { version?: number } | undefined)?.version ?? null, also_reported_by: i.also_reported_by,
      user_feedback: i.user_feedback, feedback_at: i.feedback_at, starred: i.starred, report_id: i.report_id,
      extraction_id: e?.id ?? null, validated: e?.validated ?? null, propagation: e?.propagation ?? null,
      expert_reviews: e ? reviews.filter((r) => r.extraction_id === e.id).map((r) => ({ mapping_type: r.mapping_type, mapping_key: r.mapping_key, decision: r.decision, corrected_component_id: r.corrected_component_id, notes: r.notes })) : [],
    };
  });
  const { data: last } = await supabase.from("eval_snapshots").select("version").order("version", { ascending: false }).limit(1);
  const version = (last?.[0]?.version ?? 0) + 1;
  const payload = { app: "Maribly", schema: "maritime-cti-eval-snapshot/2", version, created_at: new Date().toISOString(), item_count: rows.length, provenance,
    publication_to_integration: (() => { const s = lagStats(rows.filter((r) => r.live_status === "live" && r.status === "done").map((r) => r.publication_to_integration_hours)); return { live_items: s.n, median_hours: s.median, mean_hours: s.mean, p90_hours: s.p90, backfill_excluded: rows.filter((r) => r.live_status === "backfill").length, undated_excluded: rows.filter((r) => r.live_status === "undated").length, manual_imports_excluded: rows.filter((r) => r.live_status === "manual").length }; })(),
    triage_audit: { ...auditStats(audits, items.filter((i) => i.status === "not_relevant").length, passed), labels: audits },
    items: rows,
    boards: boards.map((b) => ({ id: b.id, name: b.name, items: boardItems.filter((x) => x.board_id === b.id).map((x) => ({ item_id: x.item_id, note: x.note, added_at: x.added_at })) })) };
  const { error } = await supabase.from("eval_snapshots").insert({ version, label: `Snapshot v${version}`, item_count: rows.length, payload: payload as never });
  if (error) throw new Error(error.message);
  download(`eval-snapshot-v${version}.json`, JSON.stringify(payload, null, 2), "application/json");
  const cols = ["item_id", "source", "title", "url", "published_at", "fetched_at", "processed_at", "processing_ms", "publication_to_integration_hours", "live_status", "status", "keyword_score", "triage_score", "triage_reason", "triage_model", "extraction_model", "prompt_version", "user_feedback", "direct_components", "ttps", "cves", "expert_decisions"] as const;
  const csv = [cols.join(","), ...rows.map((r) => [r.item_id, r.source, r.title, r.url, r.published_at, r.fetched_at, r.processed_at, r.processing_ms, r.integration === "manual import" ? "manual import" : r.publication_to_integration_hours?.toFixed(2), r.live_status, r.status, r.keyword_score, r.triage_score, r.triage_reason, r.triage_model, r.extraction_model, r.prompt_version, r.user_feedback,
    r.validated?.direct_components.map((d) => `${d.component_id}@${d.confidence}`).join(" "), r.validated?.ttps.map((t) => `${t.framework}:${t.id}`).join(" "), r.validated?.cves.map((c) => c.id).join(" "), r.expert_reviews.map((x) => `${x.mapping_type}:${x.mapping_key}=${x.decision}`).join(" ")].map(csvCell).join(","))].join("\n");
  download(`eval-snapshot-v${version}.csv`, csv, "text/csv");
  return version;
}
