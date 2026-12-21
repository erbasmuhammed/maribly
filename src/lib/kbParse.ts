// Pure parsers for the MITRE knowledge bases (no network, no database), shared by the live
// knowledge-base sync (kb.server.ts) and the offline reproducibility tooling (scripts/repro).

export type KbParsedRow = {
  framework: string; technique_id: string; name: string; tactics: string[];
  description_short: string; is_subtechnique: boolean; deprecated: boolean; kb_version: string; replaced_by?: string | null;
};
export type KbCrosswalkRow = { framework: string; old_id: string; new_id: string; relation: string; old_name: string; new_name: string };
export type KbParsed = { rows: KbParsedRow[]; version: string; crosswalk?: KbCrosswalkRow[] };

const short = (s: unknown) => String(s ?? "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/\s+/g, " ").trim().slice(0, 280);

/** STIX objects the ATT&CK parser needs; everything else in a bundle can be dropped while streaming. */
export const isStixObjectOfInterest = (o: Record<string, unknown>) =>
  o["type"] === "x-mitre-collection" || o["type"] === "attack-pattern" || (o["type"] === "relationship" && o["relationship_type"] === "revoked-by");

/** ATT&CK (Enterprise or ICS) STIX 2.1 objects -> technique rows, collection version and revoked/deprecated crosswalk. */
export function parseAttackStix(framework: string, objects: Iterable<Record<string, unknown>>): KbParsed {
  const rows: (KbParsedRow & { stix_id: string })[] = [];
  const revokedBy = new Map<string, string>();
  let version = "";
  for (const o of objects) {
    if (o["type"] === "x-mitre-collection") version = String(o["x_mitre_version"] ?? version);
    if (o["type"] === "relationship" && o["relationship_type"] === "revoked-by") revokedBy.set(String(o["source_ref"]), String(o["target_ref"]));
    if (o["type"] !== "attack-pattern") continue;
    const ref = (o["external_references"] as { source_name: string; external_id?: string }[] | undefined)
      ?.find((r) => r.source_name === "mitre-attack" && r.external_id);
    if (!ref?.external_id) continue;
    rows.push({
      stix_id: String(o["id"]), framework, technique_id: ref.external_id, name: String(o["name"] ?? ""),
      tactics: ((o["kill_chain_phases"] as { phase_name: string }[] | undefined) ?? []).map((k) => k.phase_name),
      description_short: short(o["description"]), is_subtechnique: !!o["x_mitre_is_subtechnique"],
      deprecated: !!o["x_mitre_deprecated"] || !!o["revoked"], kb_version: "",
    });
  }
  const extId = new Map(rows.map((r) => [r.stix_id, r.technique_id]));
  // Same external_id can appear on a revoked and an active object: keep the active one.
  const byId = new Map<string, KbParsedRow>();
  for (const { stix_id, ...r } of rows) {
    r.kb_version = version;
    const target = revokedBy.get(stix_id);
    r.replaced_by = target ? extId.get(target) ?? null : null;
    const prev = byId.get(r.technique_id);
    if (!prev || (prev.deprecated && !r.deprecated)) byId.set(r.technique_id, r);
  }
  const out = [...byId.values()];
  const crosswalk = out.filter((r) => r.deprecated).map((r) => ({
    framework, old_id: r.technique_id, new_id: r.replaced_by ?? "", relation: r.replaced_by ? "revoked-by" : "deprecated",
    old_name: r.name, new_name: r.replaced_by ? byId.get(r.replaced_by)?.name ?? "" : "",
  }));
  return { rows: out, version, crosswalk };
}

/** EMB3D STIX bundle -> threat rows. The dataset release comes from the bundle file name (objects carry their own revision). */
export function parseEmb3dStix(doc: { objects: Record<string, unknown>[] }, release: string): KbParsed {
  const rows: KbParsedRow[] = [];
  for (const o of doc.objects) {
    if (o["type"] !== "vulnerability" || !o["x_mitre_emb3d_threat_id"]) continue;
    rows.push({
      framework: "EMB3D", technique_id: String(o["x_mitre_emb3d_threat_id"]), name: String(o["name"] ?? ""),
      tactics: [String(o["x_mitre_emb3d_threat_category"] ?? "")].filter(Boolean),
      description_short: short(o["description"]), is_subtechnique: false, deprecated: !!o["revoked"] || !!o["x_mitre_deprecated"],
      kb_version: release,
    });
  }
  return { rows, version: release };
}

export type AtlasDoc = {
  collection?: { version?: string }; tactics?: Record<string, { name: string }>;
  techniques?: Record<string, { id?: string; name: string; description?: string; tactics?: string[]; "subtechnique-of"?: string; deprecated?: boolean; maturity?: string }>;
  relationships?: Record<string, Record<string, { source?: string; target?: string; "relationship-type"?: string }[]>>;
};
/** ATLAS YAML (dist/v6 format, already parsed) -> technique rows. */
export function parseAtlasDoc(doc: AtlasDoc): KbParsed {
  const version = String(doc.collection?.version ?? "");
  const tacticName = (id: string) => doc.tactics?.[id]?.name ?? id;
  const techTactics = new Map<string, Set<string>>();
  for (const group of Object.values(doc.relationships ?? {})) for (const list of Object.values(group ?? {})) {
    if (!Array.isArray(list)) continue;
    for (const r of list) {
      if (r.source?.startsWith("AML.T") && !r.source.startsWith("AML.TA") && r.target?.startsWith("AML.TA")) {
        if (!techTactics.has(r.source)) techTactics.set(r.source, new Set());
        techTactics.get(r.source)!.add(tacticName(r.target));
      }
    }
  }
  const rows: KbParsedRow[] = Object.entries(doc.techniques ?? {}).map(([key, t]) => {
    const id = t.id ?? key;
    return {
      framework: "ATLAS", technique_id: id, name: t.name, kb_version: version,
      tactics: t.tactics?.map(tacticName) ?? [...(techTactics.get(id) ?? [])],
      description_short: short(t.description), is_subtechnique: /\.\d{3}$/.test(id), deprecated: !!t.deprecated,
    };
  });
  return { rows, version };
}

/** Automatic Enterprise<->ICS equivalences: active techniques whose names are identical after normalisation. */
export function sameNameEquivalences(kb: Pick<KbParsedRow, "framework" | "technique_id" | "name" | "deprecated">[]) {
  const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");
  const ics = new Map<string, string[]>();
  for (const k of kb) if (k.framework === "ATT&CK ICS" && !k.deprecated) ics.set(key(k.name), [...(ics.get(key(k.name)) ?? []), k.technique_id]);
  return kb.filter((k) => k.framework === "ATT&CK Enterprise" && !k.deprecated)
    .flatMap((e) => (ics.get(key(e.name)) ?? []).map((i) => ({ enterprise_id: e.technique_id, ics_id: i, relation: "same name", source: "auto" })));
}

/** Revoked-by/deprecated crosswalk rows from parsed KB rows (the shape makeResolver expects). */
export function crosswalkFromRows(rows: Pick<KbParsedRow, "framework" | "technique_id" | "name" | "deprecated" | "replaced_by">[]): KbCrosswalkRow[] {
  const name = new Map(rows.map((r) => [`${r.framework}|${r.technique_id}`, r.name]));
  return rows.filter((r) => r.deprecated).map((r) => ({
    framework: r.framework, old_id: r.technique_id, new_id: r.replaced_by ?? "", relation: r.replaced_by ? "revoked-by" : "deprecated",
    old_name: r.name, new_name: r.replaced_by ? name.get(`${r.framework}|${r.replaced_by}`) ?? "" : "",
  }));
}
