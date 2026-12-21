import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { useFeed } from "./useFeed";
import { timed } from "./memo";
import { fetchAiFeeds, fetchAlertState, fetchBoardItems, fetchBoards, saveAlertState, type AlertState } from "./feedStore";
import { alertReasons, type AlertRule } from "./feedQuery";
import { feedLabel, inFeed } from "./feedViews";

// Keep memoized list and count inputs stable as unrelated queries resolve.
const noFeeds: Awaited<ReturnType<typeof fetchAiFeeds>> = [];
const noBoards: Awaited<ReturnType<typeof fetchBoards>> = [];
const noItems: Awaited<ReturnType<typeof fetchBoardItems>> = [];

export function useFeedAux(alertsOnly = false) {
  const alerts = useQuery({ queryKey: ["feed_alerts"], queryFn: fetchAlertState });
  const keys = Object.keys(alerts.data?.rules ?? {});
  const needsBoards = !alertsOnly || keys.some(k => k.startsWith("b:"));
  const aiFeeds = useQuery({ queryKey: ["ai_feeds"], queryFn: fetchAiFeeds });
  const boards = useQuery({ queryKey: ["boards"], enabled: needsBoards, queryFn: fetchBoards });
  const boardItems = useQuery({ queryKey: ["board_items"], enabled: needsBoards || keys.includes("saved"), queryFn: fetchBoardItems });
  return { aiFeeds: aiFeeds.data ?? noFeeds, boards: boards.data ?? noBoards, boardItems: boardItems.data ?? noItems, alerts: alerts.data ?? { rules: {}, seen_at: null } };
}

export type Notification = { key: string; label: string; itemId: string; reportId: string | null; url: string; title: string; reasons: string[]; at: string };

export function useAlerts() {
  const qc = useQueryClient();
  const { aiFeeds, boards, boardItems, alerts } = useFeedAux(true);
  const hasRules = Object.values(alerts.rules).some(r => r.enabled) || aiFeeds.some(f => f.alert?.enabled);
  const { cards, components } = useFeed({ passive: !hasRules });
  const notifications = useMemo(() => timed("feed:alerts", () => {
    const rules: [string, AlertRule][] = [...Object.entries(alerts.rules), ...aiFeeds.filter((f) => f.alert?.enabled).map((f) => [`ai:${f.id}`, f.alert] as [string, AlertRule])];
    if (!rules.length) return [] as Notification[];
    const since = alerts.seen_at ? Date.parse(alerts.seen_at) : Date.now() - 7 * 86400e3;
    const ctx = { components, aiFeeds, boards, boardItems, downstream: false };
    const out: Notification[] = [];
    for (const c of cards) {
      const at = c.item.processed_at ?? c.item.fetched_at;
      if (Date.parse(at) <= since || c.item.status === "duplicate") continue;
      for (const [key, rule] of rules) {
        if (!inFeed(key, c, ctx)) continue;
        const reasons = alertReasons(c, rule);
        if (reasons.length) out.push({ key, label: feedLabel(key, ctx), itemId: c.item.id, reportId: c.item.report_id, url: c.item.url, title: c.item.title, reasons, at });
      }
    }
    return out.sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 50);
  }), [cards, components, aiFeeds, boards, boardItems, alerts]);
  async function setRule(key: string, rule: AlertRule | null) {
    const rules = { ...alerts.rules }; if (rule) rules[key] = rule; else delete rules[key];
    await saveAlertState({ ...alerts, rules }); qc.invalidateQueries({ queryKey: ["feed_alerts"] });
  }
  async function markSeen() { await saveAlertState({ ...alerts, seen_at: new Date().toISOString() } as AlertState); qc.invalidateQueries({ queryKey: ["feed_alerts"] }); }
  return { notifications, rules: alerts.rules, setRule, markSeen };
}
