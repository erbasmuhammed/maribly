// "This week at sea": the few analysed news items of a 7-day window that matter most for a ship, ranked by fixed
// rules (urgency first, then the feed's priority, then recency), with near-identical items folded together and at
// most two items per ship system so one busy topic does not fill the list. Pure; tested in src/lib/weekly.test.ts.
import type { Component } from "./analysis";
import type { FeedCard } from "./useFeed";
import { newsKind } from "./newsKind";
import { shipImpact, type ShipImpact, type Urgency } from "./shipImpact";

const RANK: Record<Urgency, number> = { act: 0, watch: 1, background: 2 };
/** One ranked news item; `similar` holds near-identical items from the same source (e.g. sibling CVEs of one
 * advisory), `more` counts this week's other items on the same ship system that were left out for variety. */
export type WeeklyEntry = { card: FeedCard; impact: ShipImpact; similar: FeedCard[]; more: number };

/** Most items one ship system may take in the list, so one busy topic does not crowd out the rest. */
export const PER_SYSTEM = 2;

/** Start and end of the window `weeksBack` weeks before `now` (0 = the last 7 days). */
export function weekWindow(now: number, weeksBack = 0): { from: number; to: number } {
  const to = now - weeksBack * 7 * 86400e3;
  return { from: to - 7 * 86400e3, to };
}

/** Same source and the same title once CVE IDs and numbers are taken out. */
export function similarKey(c: FeedCard): string {
  const t = c.item.title.toLowerCase().replace(/cve-\d{4}-\d+/g, "").replace(/\d+/g, "").replace(/[^a-z]+/g, " ").trim();
  return `${c.source?.name ?? c.item.source_id ?? ""}|${t.slice(0, 80)}`;
}

export function weeklyTop(cards: readonly FeedCard[], components: readonly Component[], window: { from: number; to: number }, size = 5): { top: WeeklyEntry[]; total: number; counts: Record<Urgency, number> } {
  const inWeek = cards.filter((c) => c.ext && c.item.status !== "duplicate" && Date.parse(c.date) >= window.from && Date.parse(c.date) < window.to);
  const all = inWeek.map((card) => ({ card, impact: shipImpact(card.item, newsKind(card.ext?.validated), card.ext?.validated, components, card.kev), similar: [] as FeedCard[], more: 0 }));
  const order = (a: WeeklyEntry, b: WeeklyEntry) => RANK[a.impact.urgency.level] - RANK[b.impact.urgency.level] || b.card.priority - a.card.priority || b.card.date.localeCompare(a.card.date);
  all.sort(order);
  const counts: Record<Urgency, number> = { act: 0, watch: 0, background: 0 };
  for (const e of all) counts[e.impact.urgency.level]++;
  // Fold near-identical items into the best-ranked one.
  const byKey = new Map<string, WeeklyEntry>();
  const entries: WeeklyEntry[] = [];
  for (const e of all) { const k = similarKey(e.card); const first = byKey.get(k); if (first) first.similar.push(e.card); else { byKey.set(k, e); entries.push(e); } }
  // At most PER_SYSTEM items per main ship system; background items only fill free places, and only with a ship
  // system. If the week is too thin for variety, the skipped items fill what is left.
  // Shore incidents (company or port IT) share one place-holder "system", so they too take at most PER_SYSTEM places.
  const sys = (e: WeeklyEntry) => e.impact.systems[0]?.id ?? (e.card.item.triage_criterion === "shore" ? "shore" : "");
  const used = new Map<string, number>();
  const top: WeeklyEntry[] = []; const skipped: WeeklyEntry[] = [];
  const take = (list: WeeklyEntry[]) => { for (const e of list) { if (top.length >= size) return; const k = sys(e); if (k && (used.get(k) ?? 0) >= PER_SYSTEM) { skipped.push(e); continue; } used.set(k, (used.get(k) ?? 0) + 1); top.push(e); } };
  take(entries.filter((e) => e.impact.urgency.level !== "background"));
  take(entries.filter((e) => e.impact.urgency.level === "background" && e.impact.systems.length));
  for (const e of skipped) { if (top.length >= size) break; top.push(e); }
  top.sort(order);
  // Tell the last shown item of each system how many items on that system were left out.
  for (const e of entries) if (!top.includes(e) && e.impact.urgency.level !== "background" && sys(e)) {
    const last = [...top].reverse().find((t) => sys(t) === sys(e)); if (last) last.more += 1 + e.similar.length;
  }
  return { top, total: all.length, counts };
}
