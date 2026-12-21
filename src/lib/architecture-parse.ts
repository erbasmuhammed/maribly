// Pure (browser- and script-safe) parsers for architecture JSON and the baseline threat model CSV.
export type ArchEdge = { from: string; to: string; relation: string; notes: string };
export type ArchLayer = { id: string; name: string; groups?: string[] };
export type ArchComponentJson = {
  id: string; name: string; layer: string; category: string; description: string; keywords: string[];
  component_class: { primary?: string; secondary?: string }; upstream: string[]; downstream: string[];
  risk_summary: { risk_records?: number; distinct_threats?: number; max_residual_risk?: number; above_threshold_6_37?: number };
  baseline_mitigations: string[]; baseline_risk_record_count: number;
};
export type ArchitectureJson = {
  schema_version: string; architecture: string; source?: string; notes?: string[];
  layers: ArchLayer[]; components: ArchComponentJson[]; edges: ArchEdge[];
};
export type KnownThreat = { component_id: string; threat_id: string; framework: string; consequence: string; max_residual_risk: number | null; records: number };

const strArr = (x: unknown, where: string) => {
  if (x === undefined || x === null) return [];
  if (!Array.isArray(x)) throw new Error(`${where} must be an array`);
  return x.map(String);
};

export function parseArchitecture(text: string): ArchitectureJson {
  const d = JSON.parse(text) as Record<string, unknown>;
  if (Array.isArray(d)) throw new Error("Expected the architecture object (schema_version, layers, components, edges) — see the template.");
  if (!Array.isArray(d["components"])) throw new Error('Missing "components" array');
  const components = (d["components"] as Record<string, unknown>[]).map((c) => {
    if (!c["id"] || !c["name"]) throw new Error("Each component needs id and name");
    const id = String(c["id"]).trim();
    if (!/^[A-Za-z0-9._-]{1,64}$/.test(id)) throw new Error(`Invalid component id "${id}" (letters, digits, . _ - only)`);
    return {
      id, name: String(c["name"]), layer: String(c["layer"] ?? ""), category: String(c["category"] ?? ""),
      description: String(c["description"] ?? ""), keywords: strArr(c["keywords"], `${id}.keywords`),
      component_class: (c["component_class"] as ArchComponentJson["component_class"]) ?? {},
      upstream: strArr(c["upstream"], `${id}.upstream`), downstream: strArr(c["downstream"], `${id}.downstream`),
      risk_summary: (c["risk_summary"] as ArchComponentJson["risk_summary"]) ?? {},
      baseline_mitigations: strArr(c["baseline_mitigations"], `${id}.baseline_mitigations`),
      baseline_risk_record_count: Number(c["baseline_risk_record_count"] ?? 0),
    };
  });
  const ids = new Set(components.map((c) => c.id));
  const edges = ((d["edges"] as Record<string, unknown>[] | undefined) ?? []).map((e) => ({
    from: String(e["from"]), to: String(e["to"]), relation: String(e["relation"] ?? ""), notes: String(e["notes"] ?? ""),
  }));
  for (const e of edges) if (!ids.has(e.from) || !ids.has(e.to)) throw new Error(`Edge ${e.from} → ${e.to} references an unknown component`);
  return {
    schema_version: String(d["schema_version"] ?? "1.0"), architecture: String(d["architecture"] ?? ""),
    source: String(d["source"] ?? ""), notes: strArr(d["notes"], "notes"),
    layers: (d["layers"] as ArchLayer[]) ?? [], components, edges,
  };
}

/** Minimal RFC-4180 CSV parser (quoted fields, commas, newlines). */
export function parseCsv(text: string): string[][] {
  const out: string[][] = []; let row: string[] = [], f = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += ch; continue; }
    if (ch === '"') q = true; else if (ch === ",") { row.push(f); f = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(f); f = ""; if (row.some((x) => x !== "")) out.push(row); row = []; }
    else f += ch;
  }
  row.push(f); if (row.some((x) => x !== "")) out.push(row);
  return out;
}

export function parseKnownThreats(text: string): KnownThreat[] {
  const [head, ...rows] = parseCsv(text.replace(/^\uFEFF/, ""));
  const need = ["component_id", "threat_id", "framework", "consequence", "max_residual_risk", "records"];
  const idx = need.map((n) => head?.map((h) => h.trim()).indexOf(n) ?? -1);
  if (idx.some((i) => i < 0)) throw new Error(`CSV must have columns: ${need.join(", ")}`);
  return rows.map((r) => ({
    component_id: r[idx[0]!]!.trim(), threat_id: r[idx[1]!]!.trim(), framework: r[idx[2]!]!.trim(), consequence: r[idx[3]!] ?? "",
    max_residual_risk: r[idx[4]!] ? Number(r[idx[4]!]) : null, records: Number(r[idx[5]!] ?? 0) || 0,
  }));
}
