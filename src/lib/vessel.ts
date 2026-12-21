// The owner's own vessel: equipment fitted on each part of the reference architecture. Stored in app_meta
// (members read, owner/editor write through row-level security). Used to point at news that names that equipment.
import { supabase } from "@/integrations/supabase/client";
import type { Equipment } from "./intel";

const KEY = "vessel_profile";
export type VesselProfile = { name: string; equipment: Equipment[] };
export async function fetchVessel(): Promise<VesselProfile> {
  const { data } = await supabase.from("app_meta").select("value").eq("key", KEY).maybeSingle();
  const v = (data?.value ?? null) as Partial<VesselProfile> | null;
  return { name: v?.name ?? "", equipment: Array.isArray(v?.equipment) ? v!.equipment : [] };
}
export async function saveVessel(v: VesselProfile) {
  const { error } = await supabase.from("app_meta").upsert({ key: KEY, value: v as never, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
}
