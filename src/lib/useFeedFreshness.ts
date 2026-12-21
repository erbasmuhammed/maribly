import { useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/** Queries whose data changes only when an ingestion run (scheduled or manual) adds, triages or analyses items. */
export const FEED_DATA_KEYS = [["feed_items"], ["extractions"], ["reports"], ["feed_sources"], ["feed_runs"], ["feed_backlog"], ["feed_usage"], ["schedule_health"]] as const;

/** A short fingerprint of the most recently finished ingestion run (its id and finish time). */
export async function fetchFeedVersion(): Promise<string> {
  const r = await supabase.from("feed_runs").select("id,finished_at").not("finished_at", "is", null).order("finished_at", { ascending: false }).limit(1);
  if (r.error) throw new Error(r.error.message);
  const run = r.data?.[0];
  return run ? `${run.id}:${run.finished_at}` : "none";
}

/** True when the fingerprint moved on from a previously seen value (the first value only records the baseline). */
export function versionChanged(prev: string | null, next: string | undefined): boolean {
  return prev !== null && next !== undefined && prev !== next;
}

/**
 * Keeps the feed data fresh without re-downloading it on a timer. Instead of every page polling thousands of feed
 * rows every 30 seconds (most of the Supabase egress), one tiny query (one row, two columns) checks every minute,
 * only while the tab is visible, whether an ingestion run has finished, and only then are the feed queries refetched. Mounted once in the app shell.
 */
export function useFeedFreshness(enabled: boolean) {
  const qc = useQueryClient();
  const v = useQuery({ queryKey: ["feed_version"], queryFn: fetchFeedVersion, enabled, refetchInterval: 60_000, staleTime: 0 });
  const seen = useRef<string | null>(null);
  useEffect(() => {
    if (versionChanged(seen.current, v.data)) for (const queryKey of FEED_DATA_KEYS) void qc.invalidateQueries({ queryKey: [...queryKey] });
    if (v.data !== undefined) seen.current = v.data;
  }, [v.data, qc]);
}
