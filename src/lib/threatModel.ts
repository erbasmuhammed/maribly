// Closing the loop from news to the threat model: a confirmed gap can be written into baseline_threats.
// Each addition is also logged in app_meta (who added what, from which report) so it shows up as history,
// can be undone, and survives a later re-import of the threat-model file (importKnownThreats re-applies it).
import { supabase } from "@/integrations/supabase/client";

import { ADDED_FROM_NEWS } from "./provenance";
import { isMissingColumnError } from "./extractionHistory";
export { ADDED_FROM_NEWS } from "./provenance";
const KEY = "threat_model_additions";

export type ModelAddition = {
  component_id: string; framework: string; threat_id: string;
  /** The technique as the news reported it, when it differs (an Enterprise technique added via its ICS equivalent). */
  reported: string; report_id: string; title: string; at: string;
};
type GapLike = { component_id: string; equivalent_ids?: string[] | undefined; ttp: { framework: string; id: string; ics_equivalent_id?: string | null | undefined; status?: string | undefined; evidence_verified?: boolean | undefined }; report: { id: string; title: string } };

/** Where a finding goes in the threat model. The threat model never lists Enterprise techniques, so those are added
 * as an established ATT&CK ICS equivalent (curated or same-name); a model-proposed equivalent is not enough. */
export function modelTarget(f: GapLike): { framework: string; threat_id: string } | null {
  if (f.ttp.framework !== "ATT&CK Enterprise") return { framework: f.ttp.framework, threat_id: f.ttp.id };
  const ics = f.equivalent_ids?.[0];
  return ics ? { framework: "ATT&CK ICS", threat_id: ics } : null;
}

export async function fetchAdditions(): Promise<ModelAddition[]> {
  const { data } = await supabase.from("app_meta").select("value").eq("key", KEY).maybeSingle();
  return Array.isArray(data?.value) ? (data.value as unknown as ModelAddition[]) : [];
}
async function saveAdditions(list: ModelAddition[]) {
  const { error } = await supabase.from("app_meta").upsert({ key: KEY, value: list as never, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
}
const same = (a: { component_id: string; framework: string; threat_id: string }, b: typeof a) => a.component_id === b.component_id && a.framework === b.framework && a.threat_id === b.threat_id;

/** Adds each finding once (per part and technique); returns what was actually added. */
export async function addToThreatModel(findings: GapLike[]): Promise<ModelAddition[]> {
  const now = new Date().toISOString();
  const wanted: ModelAddition[] = [];
  for (const f of findings) {
    // Defensive: only findings whose technique passed validation can be written to the model.
    if (f.ttp.status !== undefined && (f.ttp.status !== "VALID" || f.ttp.evidence_verified === false)) continue;
    const target = modelTarget(f);
    if (!target) continue;
    const a = { component_id: f.component_id, ...target, reported: `${f.ttp.framework} ${f.ttp.id}`, report_id: f.report.id, title: f.report.title, at: now };
    if (!wanted.some((w) => same(w, a))) wanted.push(a);
  }
  if (!wanted.length) return [];
  const ids = [...new Set(wanted.map((w) => w.component_id))];
  const { data: existing, error: readError } = await supabase.from("baseline_threats").select("component_id,framework,threat_id").in("component_id", ids);
  if (readError) throw new Error(readError.message);
  const fresh = wanted.filter((w) => !(existing ?? []).some((e) => same(e, w)));
  if (fresh.length) {
    // Analyst additions are marked as such and never count as part of the frozen research baseline.
    const rows = fresh.map((w) => ({ component_id: w.component_id, framework: w.framework, threat_id: w.threat_id, consequence: ADDED_FROM_NEWS, max_residual_risk: null, records: 0 }));
    let { error } = await supabase.from("baseline_threats").insert(rows.map((r, i) => ({ ...r, origin: "analyst_added", added_from_report_id: fresh[i]!.report_id })) as never);
    if (isMissingColumnError(error)) ({ error } = await supabase.from("baseline_threats").insert(rows));
    if (error) throw new Error(error.message);
    const log = await fetchAdditions();
    await saveAdditions([...log.filter((l) => !fresh.some((w) => same(w, l))), ...fresh]);
  }
  return fresh;
}

/** Removes rows this feature added (never rows that came from the imported threat-model file). */
export async function removeAdditions(items: ModelAddition[]) {
  for (const a of items) {
    const { error } = await supabase.from("baseline_threats").delete()
      .eq("component_id", a.component_id).eq("framework", a.framework).eq("threat_id", a.threat_id).eq("consequence", ADDED_FROM_NEWS);
    if (error) throw new Error(error.message);
  }
  const log = await fetchAdditions();
  await saveAdditions(log.filter((l) => !items.some((a) => same(a, l))));
}

/** After a threat-model file import replaced every row, put the news additions back unless the file now has them. */
export async function reapplyAdditions(imported: { component_id: string; framework: string; threat_id: string }[]) {
  const log = await fetchAdditions();
  const missing = log.filter((a) => !imported.some((r) => same(r, a)));
  if (!missing.length) return 0;
  const rows = missing.map((w) => ({ component_id: w.component_id, framework: w.framework, threat_id: w.threat_id, consequence: ADDED_FROM_NEWS, max_residual_risk: null, records: 0 }));
  let { error } = await supabase.from("baseline_threats").insert(rows.map((r, i) => ({ ...r, origin: "analyst_added", added_from_report_id: missing[i]!.report_id })) as never);
  if (isMissingColumnError(error)) ({ error } = await supabase.from("baseline_threats").insert(rows));
  if (error) throw new Error(error.message);
  return missing.length;
}
