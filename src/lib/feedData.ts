import { memberIndex } from "@/lib/accessMode";
import { sourceHealth } from "./retiredFeeds";
import { readerRows, cappedRows, type ExtractionRow } from "./data";
import { supabase } from "@/integrations/supabase/client";
import { DEFAULT_FEED_SETTINGS, type FeedSettings } from "./feed";
import { SCHEDULE_EVERY_H, nextScheduleSlot } from "@/lib/schedule";

export type FeedSource = { id: string; name: string; kind: string; url: string; fallback_url: string | null; content_policy: string; schedule_hours: number; enabled: boolean; is_seed: boolean; last_fetch_at: string | null; last_status: string; last_error: string | null; last_item_count: number; item_count: number; created_at: string; monitoring_started_at: string; category?: string };
export type FeedItem = {
  /** English display text for an item in another language, and the publisher's own title when it is shown. */
  title_en?: string | null; summary_en?: string | null; title_original?: string; screenedForReader?: boolean;
  date_flag?: string | null; id: string; source_id: string; url: string; title: string; summary: string; published_at: string | null; fetched_at: string; status: string;
  keyword_score: number | null; relevance: number | null; relevance_reason: string | null; ai_summary: string | null; triage_model: string | null; triaged_at: string | null;
  duplicate_of: string | null; also_reported_by: string[]; report_id: string | null; extraction_model: string | null; prompt_version: string | null;
  processing_started_at: string | null; processed_at: string | null; processing_ms: number | null; attempts: number; error: string | null;
  integrated_at: string | null; is_read: boolean; starred: boolean; user_feedback: string | null; feedback_at: string | null; triage_criterion?: string | null; matched_terms?: string[] | null; integrated_trigger?: string | null;
  image_url?: string | null; image_checked_at?: string | null;
};
const COLS = "date_flag,id,source_id,url,title,summary,published_at,fetched_at,status,keyword_score,relevance,relevance_reason,ai_summary,triage_model,triaged_at,duplicate_of,also_reported_by,report_id,extraction_model,prompt_version,processing_started_at,processed_at,integrated_at,processing_ms,attempts,error,is_read,starred,user_feedback,feedback_at,triage_criterion,matched_terms,integrated_trigger,image_url,image_checked_at";

// Statuses an item can have while it is, or may become, news: these are always loaded in full. Rejected and duplicate
// items are only needed by the "Not relevant" and "All" views and the audit, so only the most recent ones are loaded.
const NEWS_STATUSES = ["queued", "triaging", "relevant", "extracting", "done", "failed"];
const REJECTED_LOADED = 4000;
// English display text (migration 20261123000000_english_titles). Until that migration is applied the columns do
// not exist; the first failed request notices and the feed loads without them.
const ENGLISH_COLS = ",title_en,summary_en";
let englishCols: boolean | null = null;
const missingColumn = (e: unknown) => /title_en|summary_en|42703|does not exist/i.test((e as Error)?.message ?? "");
/** An item written in another language is shown in English: its title (and summary when translated) is the English
 * text, and the publisher's own title stays available as `title_original`. */
export function englishFirst(it: FeedItem): FeedItem {
  if (!it.title_en) return it;
  return { ...it, title_original: it.title, title: it.title_en, ...(it.summary_en ? { summary: it.summary_en } : {}) };
}
async function withEnglish<T>(load: (cols: string) => Promise<T>): Promise<T> {
  try { const r = await load(COLS + (englishCols === false ? "" : ENGLISH_COLS)); englishCols = englishCols ?? true; return r; }
  catch (e) {
    if (englishCols !== false && missingColumn(e)) { englishCols = false; return load(COLS); }
    throw e;
  }
}
const byFetched = (x: FeedItem, y: FeedItem) => y.fetched_at.localeCompare(x.fetched_at);
/** Lightweight first page only. Never put this sample in an archive query or a count.
 * Both lists have the full archive's ordering, so any matching extraction is the latest
 * stored version. A missing match is omitted until the complete query resolves. */
export async function recentReaderRows(){
  const idx=memberIndex(); if(idx)return {items:idx.items,recent:idx.extractions};
  const [items, rows] = await Promise.all([
    withEnglish(async cols=>{
      const r=await supabase.from("feed_items").select(cols).eq("status","done")
        .in("triage_criterion",["maritime","shore"]).order("fetched_at",{ascending:false}).order("id").limit(20);
      if(r.error)throw new Error(r.error.message);
      return (r.data as unknown as FeedItem[]).map(englishFirst);
    }),
    supabase.from("extractions").select("id,report_id,model,created_at,updated_at,validated")
      .order("created_at",{ascending:false}).order("id").limit(32)
  ]);
  if(rows.error)throw new Error(rows.error.message);
  const recent=(rows.data as unknown as Omit<ExtractionRow,"propagation">[]).map(row=>({...row,propagation:[]}));
  return {items,recent};
}
/** The items every page needs: everything in or through the pipeline (queued … done, failed). */
export async function fetchFeedItems(): Promise<FeedItem[]> {
  const idx=memberIndex(); if(idx)return idx.items;
  return withEnglish(async (cols) => (await readerRows<FeedItem>((a, z) => supabase.from("feed_items").select(cols).in("status", NEWS_STATUSES).order("fetched_at", { ascending: false }).order("id").range(a, z))).map(englishFirst));
}
/** Rejected and duplicate items (the newest REJECTED_LOADED). Only the owner's "Not relevant" and "All" views and
 * the evaluation snapshot need them, so they are loaded on demand: on the hosted database this was the slowest
 * query of every page load, and it held up all the others. */
export async function fetchRejectedItems(): Promise<FeedItem[]> {
  return withEnglish(async (cols) => (await cappedRows<FeedItem>((a, z) => supabase.from("feed_items").select(cols).not("status", "in", `(${NEWS_STATUSES.join(",")})`).order("fetched_at", { ascending: false }).order("id").range(a, z), REJECTED_LOADED)).map(englishFirst));
}
export async function fetchAllFeedItems(): Promise<FeedItem[]> {
  const [news, rest] = await Promise.all([fetchFeedItems(), fetchRejectedItems()]);
  return [...news, ...rest].sort(byFetched);
}
/** Items that arrived or finished processing since `since` (the time the open list was loaded), with just the
 * fields needed to tell whether they belong in the news. A cheap check the news page runs every few minutes, so
 * it can offer new items without reloading the whole feed. */
export async function fetchFeedChanges(since: string) {
  const idx=memberIndex(); if(idx)return [];
  const at = `"${since}"`;
  const r = await supabase.from("feed_items").select(`id,title,summary,status,relevance,triage_criterion${englishCols ? ENGLISH_COLS : ""}`)
    .or(`fetched_at.gt.${at},triaged_at.gt.${at},integrated_at.gt.${at}`).neq("status", "duplicate").limit(500);
  if (r.error) throw new Error(r.error.message);
  return (r.data as unknown as FeedItem[]).map(englishFirst) as Pick<FeedItem, "id" | "title" | "summary" | "status" | "relevance" | "triage_criterion">[];
}
export async function fetchSources() {
  const idx=memberIndex(); if(idx)return idx.sources;
  const r = await supabase.from("feed_sources").select("*").order("created_at");
  if (r.error) throw new Error(r.error.message);
  return r.data as FeedSource[];
}
export async function fetchFeedSettings(): Promise<FeedSettings> {
  const r = await supabase.from("app_meta").select("value").eq("key", "feed_settings").maybeSingle();
  return { ...DEFAULT_FEED_SETTINGS, ...((r.data?.value ?? {}) as Partial<FeedSettings>) };
}
export async function fetchUsageToday() {
  const r = await supabase.from("feed_ai_usage").select("*").eq("day", new Date().toISOString().slice(0, 10)).maybeSingle();
  return r.data ?? { triage_calls: 0, triaged_items: 0, extractions: 0 };
}
export async function fetchRuns() {
  const r = await supabase.from("feed_runs").select("*").order("started_at", { ascending: false }).limit(10);
  if (r.error) throw new Error(r.error.message);
  return r.data;
}
export async function fetchPause() {
  const r = await supabase.from("app_meta").select("value").eq("key", "feed_pause").maybeSingle();
  return (r.data?.value as { reason?: string } | null)?.reason ?? null;
}
export async function updateItem(id: string, patch: Partial<Pick<FeedItem, "is_read" | "starred" | "user_feedback" | "feedback_at">>) {
  const idx=memberIndex(); if(idx)return undefined;
  const { error } = await supabase.from("feed_items").update(patch).eq("id", id);
  if (error) throw new Error(error.message);
}
/** Scheduled ingestion health: last successful scheduled run and the next full-run slot (every SCHEDULE_EVERY_H hours). */
export async function fetchQueueHealth() {
  const weekAgo = new Date(Date.now() - 7 * 86400e3).toISOString();
  const [pending, overdue, last] = await Promise.all([
    supabase.from("feed_items").select("triaged_at", { count: "exact" }).eq("status", "relevant").order("triaged_at").limit(1),
    supabase.from("feed_items").select("id", { count: "exact", head: true }).eq("status", "relevant").lt("triaged_at", weekAgo),
    supabase.from("feed_items").select("integrated_at").eq("status", "done").eq("integrated_trigger", "schedule").not("integrated_at","is",null).order("integrated_at", { ascending: false }).limit(1),
  ]);
  const error = pending.error ?? overdue.error ?? last.error;
  if (error) throw new Error(error.message);
  return { waiting: pending.count ?? 0, overdue: overdue.count ?? 0, oldest: pending.data?.[0]?.triaged_at, last: last.data?.[0]?.integrated_at };
}

export async function fetchScheduleHealth() {
  const destination = await supabase.from("app_meta").select("value").eq("key", "ingest_url").maybeSingle();
  if (destination.error) throw new Error(destination.error.message);
  const configured = typeof destination.data?.value === "string" && /^https?:\/\//.test(destination.data.value);
  const [r, h, fs] = await Promise.all([
    supabase.from("feed_runs").select("started_at,finished_at").eq("trigger", "schedule").not("finished_at", "is", null).order("started_at", { ascending: false }).limit(1),
    supabase.from("feed_runs").select("started_at,finished_at,trigger,summary").in("trigger", ["schedule", "schedule_skipped", "schedule_failed"]).order("started_at", { ascending: false }).limit(5),
    supabase.from("feed_sources").select("name,url,enabled,last_status,last_error").eq("enabled", true).in("last_status", ["error", "blocked", "retrying"]),
  ]);
  const last = r.data?.[0]?.started_at ?? null;
  const next = nextScheduleSlot();

  // Until the schedule has been called once it is waiting for its first run, not delayed.
  const awaitingFirstRun = configured && !last && !(h.data?.length);
  const stale = configured && !awaitingFirstRun && (!last || Date.now() - Date.parse(last) > (2 * SCHEDULE_EVERY_H + 1) * 3600e3);
  const recent = (h.data ?? []).map((x) => {
    const sm = (x.summary ?? {}) as { error?: string; extracted?: number; extractionErrors?: string[]; triageError?: string; sources?: { status?: string; source?: string }[] };
    const status = x.trigger === "schedule_skipped" ? "refused" : x.trigger === "schedule_failed" ? "failed" : x.finished_at ? "ok" : "running";
    const errs = (sm.sources ?? []).filter((s) => s.status === "error").map((s) => s.source).join(", ");
    const detail = [sm.error, sm.triageError ? "Triage interrupted" : "", errs ? `Source errors: ${errs}` : "",
      x.trigger === "schedule" && x.finished_at ? `${sm.extracted ?? 0} analysed · ${sm.extractionErrors?.length ?? 0} analysis errors` : ""].filter(Boolean).join(" · ");
    return { at: x.started_at, status, error: detail };
  });
  // Full-run slots in the last three periods with no call at all received.
  const missed: string[] = [];
  for (let k = 1; k <= 3; k++) {
    const slot = new Date(next.getTime() - k * SCHEDULE_EVERY_H * 3600e3);
    if (slot.getTime() > Date.now() - 10 * 60e3) continue;
    const hit = recent.some((r) => Math.abs(Date.parse(r.at) - slot.getTime()) < 10 * 60e3);
    if (!hit && (h.data?.length ?? 0) > 0) missed.push(slot.toISOString());
  }
  // Auto-resolve: a missed or failed slot is resolved once a later scheduled run succeeded.
  const lastOk = recent.find((r) => r.status === "ok")?.at;
  const resolved = (iso: string) => !!lastOk && Date.parse(lastOk) > Date.parse(iso);
  const openMissed = configured ? missed.filter((m) => !resolved(m)) : [];
  const failed = configured ? recent.filter((r) => r.status === "failed" && Date.now() - Date.parse(r.at) < 24 * 3600e3 && !resolved(r.at)) : [];
  const problems = [
    ...openMissed.map((m) => `Missed scheduled run at ${new Date(m).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} — no call received`),
    ...failed.map((f) => `Scheduled run at ${new Date(f.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} failed: ${f.error || "unknown error"}`),
  ];
  // Pill state: amber only when the latest scheduled run failed or the most recent slot had no call.
  const lastSlot = new Date(next.getTime() - SCHEDULE_EVERY_H * 3600e3);
  const lastHourMissed = openMissed.some((m) => Date.parse(m) === lastSlot.getTime());
  const latestFailed = configured && recent[0]?.status === "failed";
  const attention = latestFailed || lastHourMissed;
  // Degraded: enabled sources whose most recent fetch failed. Publishers that block automated requests and feeds
  // the publisher retired are listed separately: they are not a fault in the pipeline.
  const rows = (fs.data ?? []) as { name: string; url: string; enabled: boolean; last_status: string; last_error: string | null }[];
  const failingSources = rows.filter((s) => sourceHealth(s) === "failing").map((s) => s.name);
  const blockedSources = rows.filter((s) => sourceHealth(s) === "blocked").map((s) => s.name);
  // Temporary problems (timeouts, server errors) are retried for up to 48 hours before they count as failing.
  // A publisher's maintenance page is listed with them: retried on every run, never a fault of the pipeline.
  const retryingSources = rows.filter((s) => sourceHealth(s) === "retrying" || sourceHealth(s) === "maintenance" || sourceHealth(s) === "unavailable").map((s) => s.name);
  return { configured, last, next: next.toISOString(), stale, awaitingFirstRun, recent, missed: openMissed, problems, attention, latestFailed, lastHourMissed, failingSources, blockedSources, retryingSources };
}
