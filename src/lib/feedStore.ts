import { kbPages } from "./data";
import { memberIndex } from "@/lib/accessMode";
import { supabase } from "@/integrations/supabase/client";
import type { FeedDefinition, AlertRule } from "./feedQuery";

export type AiFeed = { id: string; name: string; icon: string; definition: FeedDefinition; alert: AlertRule; created_at: string };
export type BoardRow = { id: string; name: string; created_at: string };
export type BoardItem = { board_id: string; item_id: string; note: string; added_at: string };
export type Mute = { id: string; feed_key: string | null; kind: "keyword" | "source"; value: string };
export type BriefRow = { id: string; feed_key: string; feed_label: string; range_days: number; model: string; content: unknown; item_ids: string[]; created_at: string };
export type SearchHit = { item_id: string; rank: number; snippet: string; matched: string[] | null };

const must = <T,>(r: { data: T | null; error: { message: string } | null }) => { if (r.error) throw new Error(r.error.message); return r.data as T; };

export const fetchAiFeeds = async () => memberIndex() ? [] : must(await supabase.from("ai_feeds").select("*").order("created_at")) as unknown as AiFeed[];
export const fetchBoards = async () => memberIndex() ? [] : must(await supabase.from("boards").select("*").order("created_at")) as BoardRow[];
export const fetchBoardItems = async () => memberIndex() ? [] : must(await supabase.from("board_items").select("*")) as BoardItem[];
export const fetchMutes = async () => memberIndex() ? [] : must(await supabase.from("mute_filters").select("id,feed_key,kind,value")) as Mute[];
export const fetchBriefs = async (feedKey: string) => memberIndex() ? [] : must(await supabase.from("feed_briefs").select("*").eq("feed_key", feedKey).order("created_at", { ascending: false }).limit(5)) as BriefRow[];

/** Concept-expanded search: every group (one per query term) must match one of its alternatives. */
export async function searchFeed(groups: string[][], excludes: string[]): Promise<SearchHit[]> {
  if (!groups.length) return [];
  const idx=memberIndex();
  if(idx)return idx.items.flatMap(item=>{
    const text=[item.title,item.ai_summary,idx.sources.find(s=>s.id===item.source_id)?.name].join(" ").toLowerCase();
    const matches=(s:string)=>text.includes(s.toLowerCase());
    return groups.every(g=>g.some(matches)) && !excludes.some(matches)
      ? [{item_id:item.id,rank:1,snippet:item.ai_summary??"",matched:null}]:[];
  });
  return must(await supabase.rpc("search_feed_x", { groups: groups as never, excludes, lim: 300 })) as SearchHit[];
}

export async function saveAiFeed(f: { id?: string; name: string; icon: string; definition: FeedDefinition; alert?: AlertRule }) {
  const row = { name: f.name, icon: f.icon, definition: f.definition as never, alert: (f.alert ?? {}) as never };
  if (f.id) { must(await supabase.from("ai_feeds").update(row).eq("id", f.id)); return f.id; }
  const { data: u } = await supabase.auth.getUser();
  return (must(await supabase.from("ai_feeds").insert({ ...row, created_by: u.user?.id ?? null }).select("id").single()) as { id: string }).id;
}
export const deleteAiFeed = async (id: string) => { must(await supabase.from("ai_feeds").delete().eq("id", id)); };
export const createBoard = async (name: string) => (must(await supabase.from("boards").insert({ name }).select("*").single()) as BoardRow);
export const deleteBoard = async (id: string) => { must(await supabase.from("boards").delete().eq("id", id)); };
export const addToBoard = async (board_id: string, item_id: string, note: string) => { must(await supabase.from("board_items").upsert({ board_id, item_id, note })); };
export const removeFromBoard = async (board_id: string, item_id: string) => { must(await supabase.from("board_items").delete().eq("board_id", board_id).eq("item_id", item_id)); };
export const addMute = async (m: Omit<Mute, "id">) => { must(await supabase.from("mute_filters").insert(m)); };
export const deleteMute = async (id: string) => { must(await supabase.from("mute_filters").delete().eq("id", id)); };
export async function markAllRead(ids: string[]) {
  for (let i = 0; i < ids.length; i += 200) must(await supabase.from("feed_items").update({ is_read: true }).in("id", ids.slice(i, i + 200)));
}

export type AlertState = { rules: Record<string, AlertRule>; seen_at: string | null };
export async function fetchAlertState(): Promise<AlertState> {
  if(memberIndex())return {rules:{},seen_at:null};
  const { data } = await supabase.from("app_meta").select("value").eq("key", "feed_alerts").maybeSingle();
  const v = (data?.value ?? {}) as Partial<AlertState>;
  return { rules: v.rules ?? {}, seen_at: v.seen_at ?? null };
}
export async function saveAlertState(s: AlertState) {
  if(memberIndex())return;
  must(await supabase.from("app_meta").upsert({ key: "feed_alerts", value: s as never, updated_at: new Date().toISOString() }));
}

export type KbTech = { framework: string; technique_id: string; name: string; tactics: string[]; description_short: string; deprecated: boolean; replaced_by: string | null };
export async function fetchKbTechniques() {
  const idx=memberIndex(); if(idx)return idx.kb;
  return kbPages<KbTech>("framework,technique_id,name,tactics,description_short,deprecated,replaced_by");
}
