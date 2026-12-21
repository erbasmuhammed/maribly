// Architecture JSON (schema_version 1.0) + Baseline threat model CSV parsing and import.
import { supabase } from "@/integrations/supabase/client";

export * from "./architecture-parse";
import type { ArchitectureJson, KnownThreat } from "./architecture-parse";


export async function importArchitecture(a: ArchitectureJson, fileName: string) {
  const rows = a.components.map((c, i) => ({ ...c, sort_order: i, baseline_risk_ids: [] as string[] }));
  const ids = rows.map((r) => r.id);
  let r = await supabase.from("components").upsert(rows as never, { onConflict: "id" });
  if (r.error) throw new Error(r.error.message);
  const keep = new Set(ids);
  const existing = await supabase.from("components").select("id");
  if (existing.error) throw new Error(existing.error.message);
  const stale = (existing.data ?? []).map((x) => x.id).filter((id) => !keep.has(id));
  r = stale.length ? await supabase.from("components").delete().in("id", stale) : r;
  if (r.error) throw new Error(r.error.message);
  r = await supabase.from("arch_edges").delete().neq("from_id", "");
  if (r.error) throw new Error(r.error.message);
  if (a.edges.length) {
    r = await supabase.from("arch_edges").insert(a.edges.map((e) => ({ from_id: e.from, to_id: e.to, relation: e.relation, notes: e.notes })));
    if (r.error) throw new Error(r.error.message);
  }
  const meta = { file: fileName, count: rows.length, edges: a.edges.length, at: new Date().toISOString(), schema_version: a.schema_version, architecture: a.architecture, source: a.source, notes: a.notes, layers: a.layers };
  r = await supabase.from("app_meta").upsert({ key: "architecture_import", value: meta as never, updated_at: new Date().toISOString() });
  if (r.error) throw new Error(r.error.message);
  return { components: rows.length, edges: a.edges.length };
}


export async function importKnownThreats(rows: KnownThreat[], fileName: string) {
  // Each import is a baseline version identified by the SHA-256 of its content; rows remember their version and
  // origin, so the imported research baseline stays separable from analyst additions.
  const { baselineFingerprint } = await import("./provenance");
  const { isMissingColumnError } = await import("./extractionHistory");
  const fp = baselineFingerprint(rows);
  const v = await supabase.from("baseline_versions").insert({ label: fileName, source: "CSV import", file_name: fileName, rows: fp.rows, records: fp.records, content_sha256: fp.sha256 } as never).select("id").single();
  const versionId = v.error ? null : (v.data as { id: string }).id;
  let r = await supabase.from("baseline_threats").delete().gte("id", 0);
  if (r.error) throw new Error(r.error.message);
  for (let i = 0; i < rows.length; i += 500) {
    const chunk = rows.slice(i, i + 500);
    r = await supabase.from("baseline_threats").insert(versionId ? chunk.map((x) => ({ ...x, origin: "imported", baseline_version_id: versionId })) as never : chunk);
    if (r.error && isMissingColumnError(r.error)) r = await supabase.from("baseline_threats").insert(chunk);
    if (r.error) throw new Error(r.error.message);
  }
  await supabase.from("app_meta").upsert({ key: "baseline_import", value: { file: fileName, rows: rows.length, records: fp.records, sha256: fp.sha256, baseline_version_id: versionId, at: new Date().toISOString() } as never, updated_at: new Date().toISOString() });
  // Techniques added from the news are kept across a re-import (see src/lib/threatModel.ts).
  const { reapplyAdditions } = await import("./threatModel");
  await reapplyAdditions(rows);
  return rows.length;
}

export const ARCH_TEMPLATE: ArchitectureJson = {
  schema_version: "1.0",
  architecture: "Short name of the architecture",
  source: "Where the data comes from",
  notes: ["Edges are architectural/functional dependencies, not verified attack paths."],
  layers: [
    { id: "Layer 1", name: "Physical Systems and Interfaces", groups: ["1.1 Communication System", "1.2 Propulsion and Steering System", "1.3 Navigation System", "1.4 Sensor and Data Acquisition System"] },
    { id: "Layer 2", name: "Decision-Making and Autonomy" },
    { id: "Layer 3", name: "Decision Inputs and Decision-Support Functions" },
  ],
  components: [
    {
      id: "1.3.4", name: "GNSS/GPS Receiver", layer: "Layer 1", category: "Navigation System",
      description: "Receives satellite positioning and timing signals.", keywords: ["GNSS", "GPS", "jamming", "spoofing"],
      component_class: { primary: "ICS", secondary: "Embedded" }, upstream: [], downstream: ["1.3.1"],
      risk_summary: { risk_records: 0, distinct_threats: 0, max_residual_risk: 0, above_threshold_6_37: 0 },
      baseline_mitigations: ["Communication Authenticity (ICS, 75%)"], baseline_risk_record_count: 0,
    },
    {
      id: "1.3.1", name: "Navigation Data Integration", layer: "Layer 1", category: "Navigation System",
      description: "Fuses navigation inputs into a situational picture.", keywords: ["sensor fusion"],
      component_class: { primary: "ICS" }, upstream: ["1.3.4"], downstream: [],
      risk_summary: {}, baseline_mitigations: [], baseline_risk_record_count: 0,
    },
  ],
  edges: [{ from: "1.3.4", to: "1.3.1", relation: "Provides positioning input to", notes: "Optional free-text explanation." }],
};
