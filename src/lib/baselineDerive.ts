// Derives Maribly's baseline threat-model table from the PASTA baseline replication package
// (data/02_risk/retained_risk_instances.csv). Pure: no file or network access.
//
// One row per (component, framework, threat/vulnerability identifier):
//   records            = number of retained risk instances with that identifier on that component
//   max_residual_risk  = highest residual_risk among those instances
//   consequence        = the distinct consequences of those instances, sorted, joined with "; "
// Package source_type "ATT&CK" contains only ATT&CK for ICS identifiers (T0xxx) and is stored as "ATT&CK ICS".
import { parseCsv, type KnownThreat } from "./architecture-parse";

export type RiskInstance = { component_name: string; threat_id: string; source_type: string; consequence: string; residual_risk: number };

export function parseRetainedRiskInstances(text: string): RiskInstance[] {
  const [head, ...rows] = parseCsv(text.replace(/^\uFEFF/, ""));
  const col = (name: string) => { const i = head?.indexOf(name) ?? -1; if (i < 0) throw new Error(`retained_risk_instances.csv lacks column ${name}`); return i; };
  const [cn, id, st, cq, rr] = ["component_name", "threat_or_vulnerability_id", "source_type", "consequence", "residual_risk"].map(col) as [number, number, number, number, number];
  return rows.map((r) => ({ component_name: r[cn]!.trim(), threat_id: r[id]!.trim(), source_type: r[st]!.trim(), consequence: (r[cq] ?? "").trim(), residual_risk: Number(r[rr]) }));
}

export function frameworkOf(sourceType: string, id: string): string {
  if (sourceType === "ATT&CK") {
    if (!/^T0\d{3}(\.\d{3})?$/.test(id)) throw new Error(`ATT&CK identifier ${id} is not an ATT&CK for ICS id; refusing to guess its matrix`);
    return "ATT&CK ICS";
  }
  if (sourceType === "ATLAS" || sourceType === "EMB3D") return sourceType;
  throw new Error(`Unknown source_type ${sourceType}`);
}

const natural = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });

export function deriveBaseline(instances: RiskInstance[], componentIdByName: Map<string, string>): KnownThreat[] {
  const groups = new Map<string, { component_id: string; framework: string; threat_id: string; consequences: Set<string>; max: number; records: number }>();
  for (const r of instances) {
    const component_id = componentIdByName.get(r.component_name);
    if (!component_id) throw new Error(`Component "${r.component_name}" is not in the architecture`);
    if (!Number.isFinite(r.residual_risk)) throw new Error(`Non-numeric residual_risk for ${r.component_name} ${r.threat_id}`);
    const framework = frameworkOf(r.source_type, r.threat_id);
    const key = `${component_id}|${framework}|${r.threat_id}`;
    const g = groups.get(key) ?? { component_id, framework, threat_id: r.threat_id, consequences: new Set<string>(), max: -Infinity, records: 0 };
    g.records++; g.max = Math.max(g.max, r.residual_risk); if (r.consequence) g.consequences.add(r.consequence);
    groups.set(key, g);
  }
  return [...groups.values()]
    .sort((a, b) => natural(a.component_id, b.component_id) || a.framework.localeCompare(b.framework, "en") || natural(a.threat_id, b.threat_id))
    .map((g) => ({ component_id: g.component_id, threat_id: g.threat_id, framework: g.framework, consequence: [...g.consequences].sort((a, b) => a.localeCompare(b, "en")).join("; "), max_residual_risk: g.max, records: g.records }));
}

/** Placeholder written instead of EMB3D threat names in the redistributable baseline (dataset 1.2.0 on). In the
 * replication package the consequence of every EMB3D risk instance is the EMB3D threat name, which the EMB3D Terms of
 * Use do not let us redistribute. Novelty labels use only (component, framework, identifier), so no result depends on it. */
export const EMB3D_NAME_WITHHELD = "EMB3D threat name withheld";
export function withholdEmb3dNames(rows: KnownThreat[]): KnownThreat[] {
  return rows.map((r) => (r.framework === "EMB3D" && r.consequence ? { ...r, consequence: EMB3D_NAME_WITHHELD } : r));
}

const cell = (v: string | number | null) => { const s = v === null ? "" : String(v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export function baselineToCsv(rows: KnownThreat[]): string {
  const cols = ["component_id", "threat_id", "framework", "consequence", "max_residual_risk", "records"] as const;
  return `${[cols.join(","), ...rows.map((r) => cols.map((c) => cell(r[c])).join(","))].join("\n")}\n`;
}

/** Per-component counts, for checking a derived baseline against the architecture's stored risk summaries. */
export function componentRiskCounts(rows: KnownThreat[]) {
  const out = new Map<string, { distinct_threats: number; risk_records: number; max_residual_risk: number }>();
  for (const r of rows) {
    const c = out.get(r.component_id) ?? { distinct_threats: 0, risk_records: 0, max_residual_risk: -Infinity };
    c.distinct_threats++; c.risk_records += r.records; c.max_residual_risk = Math.max(c.max_residual_risk, r.max_residual_risk ?? -Infinity);
    out.set(r.component_id, c);
  }
  return out;
}
