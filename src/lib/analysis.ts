// Pure, deterministic helpers: validation + graph propagation (no AI).
// Validation rules are documented in docs/scientific-validation.md; every rule has a regression test.
import { sha256Hex } from "./sha256";
export type Component = {
  short_name?: string;
  id: string; name: string; layer: string; description: string;
  keywords: string[]; upstream: string[]; downstream: string[]; baseline_risk_ids: string[];
  category?: string; component_class?: { primary?: string; secondary?: string };
  risk_summary?: { risk_records?: number; distinct_threats?: number; max_residual_risk?: number; above_threshold_6_37?: number };
  baseline_mitigations?: string[]; baseline_risk_record_count?: number; sort_order?: number;
};
export type Framework = "ATT&CK Enterprise" | "ATT&CK ICS" | "ATLAS" | "EMB3D";
/** `name_sha256`: set instead of `name` when a redistributable dataset withholds a model-supplied name (EMB3D); it is
 * the SHA-256 of the normalised name, so validation gives exactly the result the plain name gave. */
export type Ttp = { framework: string; id: string; name: string; name_sha256?: string; mapping_type?: "explicit" | "inferred"; evidence_type?: EvidenceType | undefined; rationale?: string; evidence_text: string; evidence_sentences?: string[]; evidence_by_component?: Record<string, string[]>; component_ids?: string[]; ics_equivalent_id?: string | null };
export type Cve = { id: string; evidence_text: string };
export type Entity = { name: string; evidence_text: string };
export type DirectComponent = { component_id: string; confidence: number; rationale: string; evidence_text: string; evidence_type?: EvidenceType };
export type EvidenceType = "observed_activity" | "vulnerability" | "guidance_or_mitigation" | "hypothetical_threat";
/** Only observed activity and vulnerabilities can count as new attack paths; guidance and hypothetical threats are context.
 * Older extractions without a label count (backward compatible). */
export const countsAsGap = (t?: EvidenceType | null) => !t || t === "observed_activity" || t === "vulnerability";
/** Components that carry security evidence in one analysis: targeted by a valid technique
 * (observed activity or vulnerability), or labelled "vulnerability" in an item with a CVE.
 * A component that is only mentioned (e.g. product or deployment news) is not CTI activity. */
export function threatComponents(v: Pick<Validated, "ttps" | "cves" | "direct_components">): Set<string> {
  const direct = v.direct_components.filter(componentQualifies);
  const ids = new Set(direct.map((d) => d.component_id));
  const out = new Set<string>();
  for (const t of v.ttps) {
    if (!techniqueQualifies(t) || !countsAsGap(t.evidence_type)) continue;
    for (const cid of t.component_ids?.length ? t.component_ids : [...ids]) if (ids.has(cid)) out.add(cid);
  }
  // Only an NVD-confirmed CVE supports a vulnerability label; UNCHECKED (NVD unavailable) is not confirmation.
  if (v.cves.some((c) => c.evidence_verified === true && cveVerdict(c.status) === "VALID"))
    for (const d of direct) if (d.evidence_type === "vulnerability") out.add(d.component_id);
  return out;
}
/** A technique counts only when its ID and name were verified against the knowledge base and every quote passed. */
export const techniqueQualifies = (t: Pick<ValidatedTtp, "status" | "id_valid" | "evidence_verified">) => t.status === "VALID" && t.id_valid === true && t.evidence_verified === true;
/** A direct component counts only when its ID exists in the architecture and its quote passed. */
export const componentQualifies = (d: Pick<DirectComponent & Flags, "component_known" | "evidence_verified">) => d.component_known === true && d.evidence_verified === true;
export type Extraction = {
  ttps: Ttp[]; cves: Cve[]; threat_actors: Entity[]; malware: Entity[];
  affected_technologies: Entity[]; direct_components: DirectComponent[];
};
/** VALID: ID and name match the KB. NAME_MISSING: no name given. NAME_UNVERIFIED: the KB copy has no name to compare
 * (e.g. EMB3D names that may not be redistributed) - never treated as verified. */
export type TtpStatus = "VALID" | "NAME_MISMATCH" | "NAME_MISSING" | "NAME_UNVERIFIED" | "DEPRECATED" | "NOT_FOUND" | "BAD_FORMAT";
export type CveStatus = "VALID" | "NOT_FOUND" | "BAD_FORMAT" | "UNCHECKED";
/** VALID = found in NVD; INVALID = malformed or not in NVD; UNCHECKED = NVD could not be asked (never counts as valid). */
export type CveVerdict = "VALID" | "INVALID" | "UNCHECKED";
export const cveVerdict = (s?: CveStatus | null): CveVerdict => (s === "VALID" ? "VALID" : s === "NOT_FOUND" || s === "BAD_FORMAT" ? "INVALID" : "UNCHECKED");
/** VERIFIED: the quote occurs in the source and is long enough to carry meaning. TOO_SHORT: it occurs but is a trivial
 * fragment. NOT_FOUND: it does not occur. EMPTY: no quote. Presence is not semantic support: support is an analyst decision. */
export type EvidenceStatus = "VERIFIED" | "TOO_SHORT" | "NOT_FOUND" | "EMPTY";
export const EVIDENCE_RULES = { minWords: 5, minChars: 20 } as const;
export type NameCheck = "exact" | "parent_qualified" | "hash" | "unavailable";
export type Flags = { id_valid?: boolean; evidence_verified: boolean; evidence_status?: EvidenceStatus; component_known?: boolean };
export type ValidatedTtp = Ttp & Flags & { status?: TtpStatus; name_check?: NameCheck | null; official_name?: string | null; official_tactics?: string[]; kb_framework?: string | null; replaced_by?: string | null };
export type ValidatedCve = Cve & Flags & { status?: CveStatus; verdict?: CveVerdict; nvd_description?: string | null };
export type Validated = {
  ttps: ValidatedTtp[]; cves: ValidatedCve[]; threat_actors: (Entity & Flags)[];
  malware: (Entity & Flags)[]; affected_technologies: (Entity & Flags)[];
  direct_components: (DirectComponent & Flags)[];
};
export type PropagationPath = { component_id: string; from_component_id: string; path: string[]; depth: number };
/** `name_sha256` (SHA-256 of the normalised name) lets a KB copy without names still verify a name exactly. */
export type KbEntry = { framework: string; technique_id: string; name: string; tactics: string[]; deprecated: boolean; replaced_by?: string | null; name_sha256?: string | null };

export const ID_PATTERNS: Record<string, RegExp> = {
  "ATT&CK Enterprise": /^T1\d{3}(\.\d{3})?$/,
  "ATT&CK ICS": /^T[01]\d{3}(\.\d{3})?$/, // v19+ ICS also uses T1xxx IDs
  ATLAS: /^AML\.T\d{4}(\.\d{3})?$/,
  EMB3D: /^TID-\d{3}$/,
};
export const CVE_RE = /^CVE-\d{4}-\d{4,}$/;

export const normalizeEvidence = (s: string) => s.normalize("NFKC").replace(/[\u2018\u2019\u201a\u201b\u2032]/g, "'").replace(/[\u201C\u201D\u201e\u201f\u2033\u00ab\u00bb]/g, '"').replace(/[\u200b\ufeff]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
/** Technique-name normalisation: case, punctuation and spacing are ignored; nothing else. */
export const normName = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
export const nameHash = (name: string) => sha256Hex(normName(name));

const wordCount = (s: string) => s.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
/** Presence and sufficiency of one quote (rules in EVIDENCE_RULES). */
export function evidenceCheck(report: string, evidence: string | null | undefined): EvidenceStatus {
  if (!evidence?.trim()) return "EMPTY";
  if (evidenceRange(report, evidence) === null) return "NOT_FOUND";
  const needle = evidenceNeedle(evidence);
  return wordCount(needle) < EVIDENCE_RULES.minWords || needle.length < EVIDENCE_RULES.minChars ? "TOO_SHORT" : "VERIFIED";
}
/** CVE quotes: the identifier itself is an exact, checkable reference, so a quote that contains the CVE ID and occurs
 * in the source is sufficient even when shorter than the minimum (it supports "the report concerns this CVE", nothing more). */
export function cveEvidenceCheck(report: string, evidence: string | null | undefined, cveId: string): EvidenceStatus {
  const st = evidenceCheck(report, evidence);
  return st === "TOO_SHORT" && CVE_RE.test(cveId) && normalizeEvidence(evidence ?? "").includes(cveId.toLowerCase()) ? "VERIFIED" : st;
}
export function evidenceVerified(report: string, evidence: string) {
  return evidenceCheck(report, evidence) === "VERIFIED";
}
/** The worst status of several quotes (order: EMPTY, NOT_FOUND, TOO_SHORT, VERIFIED). */
export function worstEvidence(statuses: EvidenceStatus[]): EvidenceStatus {
  for (const s of ["EMPTY", "NOT_FOUND", "TOO_SHORT"] as const) if (statuses.includes(s)) return s;
  return statuses.length ? "VERIFIED" : "EMPTY";
}
const evidenceNeedle = (evidence: string) => normalizeEvidence(evidence).replace(/^(?:\.\.\.|…)+\s*|\s*(?:\.\.\.|…)+$/g, "").replace(/^["']([\s\S]*)["']$/, "$1").trim();

/** Locate normalized quotations in the untouched source, preserving offsets for highlighting. */
export function evidenceRange(report: string, evidence: string): { start: number; end: number } | null {
  let text = ""; const offsets: number[] = [];
  for (let i = 0; i < report.length; i++) {
    const normalized = report[i]?.normalize("NFKC").replace(/[\u2018\u2019\u201a\u201b\u2032]/g, "'").replace(/[\u201c\u201d\u201e\u201f\u2033\u00ab\u00bb]/g, '"').replace(/[\u200b\ufeff]/g, "").toLowerCase() ?? "";
    for (const c of normalized) {
      if (/\s/.test(c)) { if (!text.endsWith(" ")) { text += " "; offsets.push(i); } }
      else { text += c; offsets.push(i); }
    }
  }
  const needle = evidenceNeedle(evidence);
  if (!needle) return null;
  const found = text.indexOf(needle);
  const start = offsets[found], end = offsets[found + needle.length - 1];
  return found < 0 || start === undefined || end === undefined ? null : { start, end: end + 1 };
}

/** Preserve every quote and its target association while coalescing repeated technique IDs. */
export function deduplicateTtps(ttps: ValidatedTtp[], directIds: string[]): ValidatedTtp[] {
  const groups = new Map<string, ValidatedTtp[]>();
  for (const t of ttps) {
    const key = `${t.framework}|${t.id.trim()}`;
    groups.set(key, [...(groups.get(key) ?? []), t]);
  }
  return [...groups.values()].map((group) => {
    const first = group[0];
    if (!first) throw new Error("Empty technique group");
    const evidence = [...new Set(group.flatMap((t) => t.evidence_sentences ?? [t.evidence_text]))];
    const byComponent: Record<string, string[]> = {};
    for (const t of group) {
      const targets = t.component_ids?.length ? t.component_ids : directIds;
      for (const cid of targets) byComponent[cid] = [...new Set([...(byComponent[cid] ?? []), ...(t.evidence_by_component?.[cid] ?? t.evidence_sentences ?? [t.evidence_text])])];
    }
    return { ...first, component_ids: Object.keys(byComponent), evidence_sentences: evidence, evidence_by_component: byComponent,
      evidence_text: evidence.join("\n"), evidence_type: group.find((t) => t.evidence_type && countsAsGap(t.evidence_type))?.evidence_type ?? first.evidence_type,
      evidence_verified: group.every((t) => t.evidence_verified === true),
      ...(group.some((t) => t.evidence_status) ? { evidence_status: worstEvidence(group.map((t) => t.evidence_status ?? (t.evidence_verified ? "VERIFIED" : "NOT_FOUND"))) } : {}) };
  });
}

export function reverifyEvidence(v: Validated, report: string): Validated {
  const check = <T extends { evidence_text: string; evidence_verified: boolean }>(x: T): T => { const st = evidenceCheck(report, x.evidence_text); return { ...x, evidence_status: st, evidence_verified: st === "VERIFIED" }; };
  return { ...v, ttps: deduplicateTtps(v.ttps.map((t) => { const st = worstEvidence((t.evidence_sentences ?? [t.evidence_text]).map((s) => evidenceCheck(report, s))); return { ...t, evidence_status: st, evidence_verified: st === "VERIFIED" }; }), v.direct_components.map((d) => d.component_id)),
    cves: v.cves.map(check), direct_components: v.direct_components.map(check), threat_actors: v.threat_actors.map(check), malware: v.malware.map(check), affected_technologies: v.affected_technologies.map(check) };
}

/** Validate a TTP id/name against the synced MITRE knowledge base.
 * Name rule: after normalisation (case, punctuation, spacing) the name must equal the official name, or, for a
 * sub-technique, "<parent name> <sub-technique name>" (e.g. "Valid Accounts: Default Accounts"). No partial matches. */
export function validateTtp(t: Ttp, kb: Map<string, KbEntry>): Pick<ValidatedTtp, "status" | "official_name" | "official_tactics" | "kb_framework" | "id_valid" | "replaced_by" | "name_check"> {
  const id = (t.id ?? "").trim();
  const fmt = ID_PATTERNS[t.framework]?.test(id) ?? false;
  if (!fmt) return { status: "BAD_FORMAT", id_valid: false, official_name: kb.get(`${t.framework}|${id}`)?.name ?? null, official_tactics: [], kb_framework: null, name_check: null };
  const e = kb.get(`${t.framework}|${id}`);
  if (!e) return { status: "NOT_FOUND", id_valid: false, official_name: null, official_tactics: [], kb_framework: null, name_check: null };
  const base = { official_name: e.name || null, official_tactics: e.tactics, kb_framework: e.framework, replaced_by: e.replaced_by ?? null };
  if (e.deprecated) return { status: "DEPRECATED", id_valid: false, ...base, name_check: null };
  const a = normName(t.name ?? "");
  const withheld = !a && /^[0-9a-f]{64}$/.test(t.name_sha256 ?? "") ? t.name_sha256! : null;
  if (!a && !withheld) return { status: "NAME_MISSING", id_valid: false, ...base, name_check: null };
  if (withheld) {
    // Name withheld from a redistributable dataset: compare hashes. A sub-technique's "parent sub" form cannot be
    // recovered from a hash, so only the exact official name verifies.
    const official = e.name ? nameHash(e.name) : e.name_sha256 ?? null;
    if (!official) return { status: "NAME_UNVERIFIED", id_valid: false, ...base, name_check: "unavailable" };
    const ok = withheld === official;
    return { status: ok ? "VALID" : "NAME_MISMATCH", id_valid: ok, ...base, name_check: "hash" };
  }
  if (!e.name) {
    // A KB copy without names (EMB3D in the public replay package) can still verify the name through its hash.
    if (e.name_sha256) { const ok = sha256Hex(a) === e.name_sha256; return { status: ok ? "VALID" : "NAME_MISMATCH", id_valid: ok, ...base, name_check: "hash" }; }
    return { status: "NAME_UNVERIFIED", id_valid: false, ...base, name_check: "unavailable" };
  }
  if (a === normName(e.name)) return { status: "VALID", id_valid: true, ...base, name_check: "exact" };
  const parent = /\.\d{3}$/.test(id) ? kb.get(`${t.framework}|${id.slice(0, id.lastIndexOf("."))}`) : undefined;
  if (parent?.name && a === normName(`${parent.name} ${e.name}`)) return { status: "VALID", id_valid: true, ...base, name_check: "parent_qualified" };
  return { status: "NAME_MISMATCH", id_valid: false, ...base, name_check: "exact" };
}

export function validate(
  ex: Extraction, report: string, componentIds: Set<string>,
  kb: Map<string, KbEntry>, cves: Map<string, { status: CveStatus; description?: string | null }>,
): Validated {
  const ev = (e: string) => { const st = evidenceCheck(report, e); return { evidence_status: st, evidence_verified: st === "VERIFIED" }; };
  return {
    ttps: deduplicateTtps((ex.ttps ?? []).map((t) => ({ ...t, ...validateTtp(t, kb), ...ev(t.evidence_text) })), (ex.direct_components ?? []).map((d) => d.component_id)),
    cves: (ex.cves ?? []).map((c) => {
      const id = (c.id ?? "").trim().toUpperCase(); const chk = cves.get(id);
      const status: CveStatus = !CVE_RE.test(id) ? "BAD_FORMAT" : chk?.status ?? "UNCHECKED";
      const est = cveEvidenceCheck(report, c.evidence_text, id);
      return { ...c, id, status, verdict: cveVerdict(status), id_valid: status === "VALID", nvd_description: chk?.description ?? null, evidence_status: est, evidence_verified: est === "VERIFIED" };
    }),
    threat_actors: (ex.threat_actors ?? []).map((x) => ({ ...x, ...ev(x.evidence_text) })),
    malware: (ex.malware ?? []).map((x) => ({ ...x, ...ev(x.evidence_text) })),
    affected_technologies: (ex.affected_technologies ?? []).map((x) => ({ ...x, ...ev(x.evidence_text) })),
    direct_components: (ex.direct_components ?? []).map((d) => ({ ...d, component_known: componentIds.has(d.component_id), ...ev(d.evidence_text) })),
  };
}

/** BFS over downstream edges (union of each node's `downstream` and other nodes' `upstream` refs). */
export function propagate(directIds: string[], components: Component[], edges: { from_id: string; to_id: string }[] = []): PropagationPath[] {
  const adj = new Map<string, Set<string>>();
  for (const c of components) adj.set(c.id, new Set(c.downstream));
  for (const c of components) for (const u of c.upstream) adj.get(u)?.add(c.id);
  for (const e of edges) adj.get(e.from_id)?.add(e.to_id);
  const direct = new Set(directIds);
  const result = new Map<string, PropagationPath>();
  for (const start of directIds) {
    const queue: string[][] = [[start]];
    const seen = new Set([start]);
    while (queue.length) {
      const path = queue.shift()!;
      const node = path[path.length - 1]!;
      for (const nxt of adj.get(node) ?? []) {
        if (seen.has(nxt)) continue;
        seen.add(nxt);
        const p = [...path, nxt];
        if (!direct.has(nxt)) {
          const existing = result.get(nxt);
          if (!existing || existing.depth > p.length - 1) result.set(nxt, { component_id: nxt, from_component_id: start, path: p, depth: p.length - 1 });
        }
        queue.push(p);
      }
    }
  }
  return [...result.values()].sort((a, b) => a.depth - b.depth);
}

/** Review mapping keys — shared by UI, re-run cleanup and export. */
export function mappingKeys(v: Validated, prop: PropagationPath[]) {
  return new Set([
    ...v.direct_components.map((d) => `direct_component|${d.component_id}`),
    ...prop.map((p) => `downstream_component|${p.component_id}`),
    ...v.ttps.map((t) => `ttp|${t.framework}|${t.id}`),
    ...v.cves.map((c) => `cve|${c.id}`),
  ]);
}

// ---------- ID crosswalk + "new vs already modelled" (deterministic) ----------
export type CrosswalkRow = { framework: string; old_id: string; new_id: string; relation: string; old_name: string; new_name: string };
/** origin/baseline_version_id exist after migration 20261020000000 (imported rows vs analyst additions). */
export type KnownThreatRow = { component_id: string; threat_id: string; framework: string; consequence: string; max_residual_risk: number | null; records: number; origin?: string | null; baseline_version_id?: string | null };
export type Novelty = "ALREADY_MODELLED" | "COVERED_BY_EQUIVALENT" | "NEW_FOR_COMPONENT" | "NEW_TO_MODEL";
export type EquivRow = { enterprise_id: string; ics_id: string; relation: string; source: string; notes: string };

/** Resolves any (framework, id) to its current canonical id via revoked-by chains. */
export function makeResolver(crosswalk: CrosswalkRow[], kbIds: Set<string>) {
  const next = new Map<string, string>();
  for (const c of crosswalk) if (c.new_id && c.relation === "revoked-by") next.set(`${c.framework}|${c.old_id}`, c.new_id);
  return (framework: string, id: string): { canonical: string; resolved: boolean; legacy: boolean } => {
    let cur = id.trim(); const seen = new Set<string>();
    while (next.has(`${framework}|${cur}`) && !seen.has(cur)) { seen.add(cur); cur = next.get(`${framework}|${cur}`)!; }
    const known = kbIds.has(`${framework}|${id.trim()}`) || kbIds.has(`${framework}|${cur}`);
    return { canonical: `${framework}|${cur}`, resolved: known, legacy: cur !== id.trim() };
  };
}

export type NoveltyIndex = Map<string, Map<string, KnownThreatRow>>; // canonical -> component -> row
export function buildNoveltyIndex(known: KnownThreatRow[], resolve: ReturnType<typeof makeResolver>) {
  const idx: NoveltyIndex = new Map(); const unresolved = new Set<string>();
  for (const k of known) {
    const r = resolve(k.framework, k.threat_id);
    if (!r.resolved) unresolved.add(`${k.framework}|${k.threat_id}`);
    if (!idx.has(r.canonical)) idx.set(r.canonical, new Map());
    const m = idx.get(r.canonical)!; const prev = m.get(k.component_id);
    if (!prev || (k.max_residual_risk ?? 0) > (prev.max_residual_risk ?? 0)) m.set(k.component_id, k);
  }
  return { idx, unresolved };
}

export type NoveltyFinding = {
  ttp: ValidatedTtp; component_id: string; kind: "direct"; confidence: number; low_confidence: boolean; novelty: Novelty; known?: KnownThreatRow | undefined;
  legacy_id?: string | undefined; covered_by?: string | undefined; equivalent_ids?: string[] | undefined; evidence_type?: EvidenceType | undefined; context_only?: boolean;
  /** Source of the equivalence that established COVERED_BY_EQUIVALENT ("curated" or "auto" same-name); never the model. */
  covered_via?: string | undefined;
  /** ICS equivalent proposed by the extraction model. Kept for analyst review; it never establishes coverage. */
  proposed_equivalent?: string | null | undefined;
  /** Baseline threat the proposed equivalent would match on this component (review hint only). */
  proposed_covered_by?: string | null | undefined;
};

/** Only direct technique mappings can establish novelty; propagation is impact context. */
export function noveltyFindings(v: Validated, _prop: PropagationPath[], idx: NoveltyIndex, resolve: ReturnType<typeof makeResolver>, equiv: EquivRow[] = [], includeLowConfidence = false): NoveltyFinding[] {
  const direct = v.direct_components.filter(componentQualifies).map((d) => d.component_id);
  const out: NoveltyFinding[] = [];
  for (const t of deduplicateTtps(v.ttps, direct)) {
    if (!techniqueQualifies(t)) continue;
    const targets = (t.component_ids ?? []).filter((c) => direct.includes(c));
    const roots = t.component_ids?.length ? targets : direct;
    const comps = new Map<string, "direct">(roots.map((c) => [c, "direct"]));
    const canon = resolve(t.framework, t.id).canonical;
    const m = idx.get(canon);
    // Cross-matrix: Enterprise techniques are compared via their ATT&CK ICS equivalents (the baseline never models Enterprise).
    // Only established equivalences (curated, or exact same-name in the KB) can establish coverage.
    const eqRows = t.framework === "ATT&CK Enterprise" ? equiv.filter((e) => e.enterprise_id === t.id) : [];
    const eq = [...new Set(eqRows.map((e) => e.ics_id))];
    const eqMaps = eq.map((id) => ({ id, map: idx.get(resolve("ATT&CK ICS", id).canonical) })).filter((x): x is { id: string; map: Map<string, KnownThreatRow> } => !!x.map);
    // The model's own proposal is kept for review only.
    const proposed = t.framework === "ATT&CK Enterprise" ? t.ics_equivalent_id?.trim() || null : null;
    const proposedMap = proposed && !eq.includes(proposed) ? idx.get(resolve("ATT&CK ICS", proposed).canonical) : undefined;
    for (const [cid, kind] of comps) {
      const dc = v.direct_components.find((d) => d.component_id === cid);
      const confidence = dc?.confidence ?? 0;
      const evidence_type = t.evidence_type ?? dc?.evidence_type;
      const context_only = !countsAsGap(t.evidence_type) || !countsAsGap(dc?.evidence_type);
      const low_confidence = confidence < 0.6;
      if (low_confidence && !includeLowConfidence) continue;
      const mappedTtp = { ...t, evidence_text: (t.evidence_by_component?.[cid] ?? t.evidence_sentences ?? [t.evidence_text]).join("\n") };
      const known = m?.get(cid);
      const review = proposed ? { proposed_equivalent: proposed, proposed_covered_by: proposedMap?.get(cid)?.threat_id ?? null } : {};
      if (known || !eq.length) {
        const novelty: Novelty = known ? "ALREADY_MODELLED" : m ? "NEW_FOR_COMPONENT" : "NEW_TO_MODEL";
        const legacy = known ? known.threat_id : m ? [...m.values()][0]?.threat_id : undefined;
        out.push({ ttp: mappedTtp, component_id: cid, kind, confidence, low_confidence, novelty, known, legacy_id: legacy && legacy !== t.id ? legacy : undefined, evidence_type, context_only, ...review });
        continue;
      }
      const hit = eqMaps.map((em) => ({ id: em.id, row: em.map.get(cid) })).find((x) => x.row);
      const novelty: Novelty = hit ? "COVERED_BY_EQUIVALENT" : m || eqMaps.length ? "NEW_FOR_COMPONENT" : "NEW_TO_MODEL";
      const via = hit ? [...new Set(eqRows.filter((e) => e.ics_id === hit.id).map((e) => e.source))].sort().join("+") : undefined;
      out.push({ ttp: mappedTtp, component_id: cid, kind, confidence, low_confidence, novelty, known: hit?.row, covered_by: hit?.row?.threat_id, covered_via: via, equivalent_ids: eq, evidence_type, context_only, ...review });
    }
  }
  return out;
}
