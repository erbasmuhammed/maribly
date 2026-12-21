import { memberIndex } from "@/lib/accessMode";
import { supabase } from "@/integrations/supabase/client";

/** Headline numbers on the welcome page. */
export type WelcomeStats = { today: number; total: number; parts: number; gaps: number; papers: number };

const DAY_MS = 86400e3;
const RELEVANT = ["relevant", "extracting", "done"]; // isRelevantStatus

/** "Relevant items" and "New in 24 h" as two head-only count queries, so the welcome page can show them long before
 * the full feed has loaded. Same rules as isRelevantStatus and isNewItem (src/lib/feed.ts). */
export async function fetchWelcomeCounts(now = Date.now()): Promise<Pick<WelcomeStats, "today" | "total">> {
  const idx=memberIndex();
  if(idx)return {total:idx.items.length,today:idx.items.filter(i=>Date.parse(i.fetched_at)>=now-DAY_MS).length};
  const dayAgo = new Date(now - DAY_MS).toISOString(), weekAgo = new Date(now - 7 * DAY_MS).toISOString();
  const [total, today] = await Promise.all([
    supabase.from("feed_items").select("id", { count: "exact", head: true }).in("status", RELEVANT),
    supabase.from("feed_items").select("id", { count: "exact", head: true }).in("status", RELEVANT)
      .gte("fetched_at", dayAgo).or(`published_at.is.null,published_at.gte."${weekAgo}"`),
  ]);
  if (total.error) throw new Error(total.error.message);
  if (today.error) throw new Error(today.error.message);
  return { total: total.count ?? 0, today: today.count ?? 0 };
}

/** The last numbers this browser saw, shown (dimmed) on the next visit while fresh ones load. Per user. */
const key = (user: string) => `welcome:stats:${user}`;
export function readCachedStats(user: string): WelcomeStats | null {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(key(user)) ?? "null");
    if (!v || typeof v !== "object") return null;
    const o = v as Record<string, unknown>;
    return (["today", "total", "parts", "gaps", "papers"] as const).every((k) => typeof o[k] === "number") ? (o as WelcomeStats) : null;
  } catch { return null; }
}
export function writeCachedStats(user: string, s: WelcomeStats) {
  try { localStorage.setItem(key(user), JSON.stringify(s)); } catch { /* storage unavailable */ }
}
