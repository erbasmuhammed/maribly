/** Academic sources: arXiv, OpenAlex, Semantic Scholar and Crossref queries and the "G · Academic papers" category. */
/** A ransomware group's own claim of a victim (ransomware.live): unverified, so never counted as an incident. */
export const isUnverifiedClaim = (c: { source?: { kind?: string } | undefined; item: { title: string } }) => c.source?.kind === "ransomware_live" || c.source?.kind === "ransomlook" || /^Ransomware claim \(unverified\)/i.test(c.item.title);
export const isPaperSource = (src: { kind?: string; category?: string } | undefined) => !!src && (src.kind === "arxiv" || src.kind === "openalex" || src.kind === "semantic_scholar" || src.kind === "crossref" || /^(G ·|Research\b)/.test(src.category ?? ""));

/** Feed keys: all | today | saved | gaps | papers | c:<component> | g:<group prefix> | l:<layer> | ai:<id> | b:<board id> */
import type { Component } from "./analysis";
import type { FeedCard } from "./useFeed";
import { compMatch, matchDefinition } from "./feedQuery";
import { isNewItem } from "./feed";
import type { AiFeed, BoardItem, BoardRow } from "./feedStore";

/** label: display name; id: architecture id (1, 1.1, 1.1.3); short: compact component name; title: plain layer/group name. */
export type TreeNode = { key: string; label: string; children: TreeNode[]; id?: string; short?: string; title?: string };

const LAYER_LABEL: Record<string, string> = { "Layer 1": "Layer 1 · Physical systems", "Layer 2": "Layer 2 · Decision-Making & Autonomy", "Layer 3": "Layer 3 · Decision Support" };
const GROUP_LABEL: Record<string, string> = { "1.1": "1.1 Communication", "1.2": "1.2 Propulsion & Steering", "1.3": "1.3 Navigation", "1.4": "1.4 Sensors" };
const LAYER_TITLE: Record<string, string> = { "Layer 1": "Physical systems", "Layer 2": "Decision-making & autonomy", "Layer 3": "Decision support" };
const GROUP_TITLE: Record<string, string> = { "1.1": "Communication", "1.2": "Propulsion & steering", "1.3": "Navigation", "1.4": "Sensors" };

export function componentTree(components: Component[]): TreeNode[] {
  const layers = [...new Set(components.map((c) => c.layer))].sort();
  return layers.map((l) => {
    const cs = components.filter((c) => c.layer === l);
    const prefixes = [...new Set(cs.map((c) => c.id.split(".").slice(0, 2).join(".")))].filter((p) => cs.some((c) => c.id.startsWith(`${p}.`)));
    const leaf = (c: Component): TreeNode => ({ key: `c:${c.id}`, label: c.name, id: c.id, ...(c.short_name ? { short: c.short_name } : {}), children: [] });
    const children = prefixes.length
      ? prefixes.map((p) => ({ key: `g:${p}`, label: GROUP_LABEL[p] ?? p, id: p, title: GROUP_TITLE[p] ?? p, children: cs.filter((c) => c.id.startsWith(`${p}.`)).map(leaf) }))
      : cs.map(leaf);
    return { key: `l:${l}`, label: LAYER_LABEL[l] ?? l, id: l.replace(/\D+/g, ""), title: LAYER_TITLE[l] ?? l, children };
  });
}

export type FeedCtx = { components: Component[]; aiFeeds: AiFeed[]; boards: BoardRow[]; boardItems: BoardItem[]; downstream: boolean };

export function inFeed(key: string, c: FeedCard, ctx: FeedCtx): boolean {
  if (key === "all" || key === "search") return true;
  if (key === "today") return isNewItem(c.item);
  if (key === "saved") return c.item.starred || ctx.boardItems.some((b) => b.item_id === c.item.id);
  if (key === "gaps") return c.newToModel + c.newForComponent > 0;
  if (key === "papers") return isPaperSource(c.source);
  const [kind, ...rest] = key.split(":"); const v = rest.join(":");
  if (kind === "c" || kind === "g") return compMatch(c, v, ctx.downstream);
  if (kind === "l") { const ids = ctx.components.filter((x) => x.layer === v).map((x) => x.id); return ids.some((id) => compMatch(c, id, ctx.downstream)); }
  if (kind === "ai") { const f = ctx.aiFeeds.find((x) => x.id === v); return !!f && matchDefinition(c, f.definition); }
  if (kind === "b") return ctx.boardItems.some((b) => b.board_id === v && b.item_id === c.item.id);
  return false;
}

export function feedLabel(key: string, ctx: Pick<FeedCtx, "components" | "aiFeeds" | "boards">) {
  const fixed: Record<string, string> = { all: "All news", today: "Today", saved: "Saved", gaps: "New attack paths", papers: "Research papers", search: "Search" };
  if (fixed[key]) return fixed[key]!;
  const [kind, ...rest] = key.split(":"); const v = rest.join(":");
  if (kind === "c") { const c = ctx.components.find((x) => x.id === v); return c ? `${c.id} ${c.name}` : v; }
  if (kind === "g") return GROUP_LABEL[v] ?? v;
  if (kind === "l") return LAYER_LABEL[v] ?? v;
  if (kind === "ai") return ctx.aiFeeds.find((x) => x.id === v)?.name ?? "Saved search";
  if (kind === "b") return ctx.boards.find((x) => x.id === v)?.name ?? "Board";
  return key;
}

export const isComponentFeed = (key: string) => /^(c|g|l):/.test(key);
export const canBrief = (key: string) => /^(c|g|l|ai):/.test(key);
