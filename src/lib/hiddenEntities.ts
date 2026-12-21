// Names an editor marked as "not a threat actor / not malware" on the Threat actors page (for example a company or a
// government agency the AI listed as an actor). Stored in app_meta so every member sees the same list; the stored
// analyses themselves are not changed, and a hidden name can be shown again.
import { supabase } from "@/integrations/supabase/client";

const KEY = "hidden_entities";

export async function fetchHiddenEntities(): Promise<string[]> {
  const r = await supabase.from("app_meta").select("value").eq("key", KEY).maybeSingle();
  if (r.error) throw new Error(r.error.message);
  const v = r.data?.value;
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}

export async function saveHiddenEntities(keys: string[]) {
  const { error } = await supabase.from("app_meta").upsert({ key: KEY, value: [...new Set(keys)].sort() as never, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
}

/** The list after hiding or showing one entity key. */
export function toggleHidden(list: string[], key: string, hide: boolean): string[] {
  // Stored keys from before spellings were merged had spaces; current keys don't.
  const s = new Set(list.map((k) => k.replace(/ /g, "")));
  if (hide) s.add(key); else s.delete(key);
  return [...s].sort();
}
