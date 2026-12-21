// Offline replay of Maribly's deterministic stages on frozen inputs: knowledge-base validation of stored LLM
// output, CVE status (frozen), quote verification, component checks, dependency propagation, baseline novelty
// classification and gap aggregation. No network, no database, no AI. Uses the same functions as the app.
import { propagate, threatComponents, validate, buildNoveltyIndex, makeResolver, type Component, type Extraction, type KbEntry, type KnownThreatRow, type CveStatus, type EquivRow, type Validated } from "./analysis";
import { collectGapFindings, gapStatus, suggestedGaps, summarizeGaps, gapKey, type GapFinding } from "./gapSummary";
import { baselineFingerprint, kbFingerprint, researchBaseline } from "./provenance";
import { crosswalkFromRows, sameNameEquivalences } from "./kbParse";
import type { ExtractionRow, Report } from "./data";

export type FrozenItem = {
  id: string;
  source: { name: string; url: string; publisher: string; licence: string; published_date: string | null; retrieved_from: string };
  title: string;
  /** The exact text the extraction model saw (reports.content). */
  content: string;
  extraction: {
    /** Stored LLM output (extractions.raw), unchanged. */
    raw: Extraction;
    model: string; app_version: string; created_at: string; updated_at: string;
    /** CVE lookups as recorded by production at extraction time (NVD CVE API 2.0). */
    cve_checks: Record<string, { status: CveStatus; description: string | null }>;
  };
};
export type KbCompact = { framework: string; version: string; names_included: boolean; techniques: { id: string; name?: string; name_sha256?: string; tactics?: string[]; deprecated: boolean; replaced_by: string | null }[] };
export type ReplayInputs = {
  items: FrozenItem[];
  components: Component[];
  edges: { from_id: string; to_id: string }[];
  kb: KbCompact[];
  curatedEquivalences: EquivRow[];
  baseline: KnownThreatRow[];
};

const natural = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });
const byKey = <T,>(f: (x: T) => string) => (a: T, b: T) => natural(f(a), f(b));

export function kbEntries(kb: KbCompact[]): KbEntry[] {
  return kb.flatMap((k) => k.techniques.map((t) => ({ framework: k.framework, technique_id: t.id, name: t.name ?? "", tactics: t.tactics ?? [], deprecated: t.deprecated, replaced_by: t.replaced_by, name_sha256: t.name_sha256 ?? null, kb_version: k.version })));
}

/** Replays one dataset. The result is plain data in a fixed order, so it can be compared byte for byte. */
export const matchingModes = ["full", "names", "curated", "identifiers"] as const;
export type MatchingMode = typeof matchingModes[number];

export function replay(inputs: ReplayInputs, matching: MatchingMode = "full") {
  const kbRows = kbEntries(inputs.kb);
  const kbMap = new Map(kbRows.map((k) => [`${k.framework}|${k.technique_id}`, k]));
  const componentIds = new Set(inputs.components.map((c) => c.id));
  const resolve = makeResolver(crosswalkFromRows(kbRows), new Set(kbMap.keys()));
  // Resolve legacy identifiers in every mode. Change only cross-catalog rules.
  const curated = matching === "full" || matching === "curated" ? inputs.curatedEquivalences : [];
  const names = matching === "full" || matching === "names" ? sameNameEquivalences(kbRows) : [];
  const equiv: EquivRow[] = [...curated, ...names.map(e => ({ ...e, notes: "" }))];
  const { idx, unresolved } = buildNoveltyIndex(inputs.baseline, resolve);

  const items = [...inputs.items].sort(byKey((i) => i.id));
  const validatedById = new Map<string, Validated>();
  const perItem = items.map((it) => {
    const cves = new Map(Object.entries(it.extraction.cve_checks).map(([id, c]) => [id.toUpperCase(), c]));
    const v = validate(it.extraction.raw, it.content, componentIds, kbMap, cves);
    validatedById.set(it.id, v);
    const direct = v.direct_components.filter((d) => d.component_known).map((d) => d.component_id);
    const prop = propagate(direct, inputs.components, inputs.edges);
    return {
      id: it.id, title: it.title,
      ttps: v.ttps.map((t) => ({ framework: t.framework, id: t.id, status: t.status ?? null, name_check: t.name_check ?? null, id_valid: t.id_valid ?? null, evidence_status: t.evidence_status ?? null, evidence_verified: t.evidence_verified, official_name: t.official_name ?? null, replaced_by: t.replaced_by ?? null, evidence_type: t.evidence_type ?? null, proposed_ics_equivalent: t.ics_equivalent_id ?? null, component_ids: [...(t.component_ids ?? [])].sort(natural) }))
        .sort(byKey((t) => `${t.framework}|${t.id}`)),
      cves: v.cves.map((c) => ({ id: c.id, status: c.status ?? null, verdict: c.verdict ?? null, evidence_status: c.evidence_status ?? null, evidence_verified: c.evidence_verified })).sort(byKey((c) => c.id)),
      direct_components: v.direct_components.map((d) => ({ component_id: d.component_id, component_known: d.component_known ?? null, evidence_status: d.evidence_status ?? null, evidence_verified: d.evidence_verified, confidence: d.confidence, evidence_type: d.evidence_type ?? null }))
        .sort(byKey((d) => d.component_id)),
      entities: { threat_actors: v.threat_actors.length, malware: v.malware.length, affected_technologies: v.affected_technologies.length, unverified_quotes: [...v.threat_actors, ...v.malware, ...v.affected_technologies].filter((x) => !x.evidence_verified).length },
      threat_components: [...threatComponents(v)].sort(natural),
      propagation: prop.map((p) => ({ component_id: p.component_id, from: p.from_component_id, depth: p.depth, path: p.path })).sort(byKey((p) => `${p.component_id}`)),
    };
  });

  // Gap stage, exactly as the Model gaps page computes it (no reviews in a frozen dataset).
  const extractionRows: ExtractionRow[] = items.map((it) => ({ id: `extraction:${it.id}`, report_id: it.id, model: it.extraction.model, created_at: it.extraction.created_at, validated: validatedById.get(it.id)!, propagation: [] }));
  const reports: Report[] = items.map((it) => ({ id: it.id, source: it.source.name, title: it.title, url: it.source.url, published_date: it.source.published_date, content: it.content, created_at: it.extraction.created_at }));
  const nov = { idx, resolve, equiv };
  const findings = collectGapFindings(extractionRows, reports, [], nov, false, false);
  const allFindings = collectGapFindings(extractionRows, reports, [], nov, true, false);
  const finding = (f: GapFinding) => ({ item: f.report.id, component_id: f.component_id, framework: f.ttp.framework, technique: f.ttp.id, novelty: f.novelty, gap_status: gapStatus(f), confidence: f.confidence, low_confidence: f.low_confidence, context_only: !!f.context_only, evidence_type: f.evidence_type ?? null, covered_by: f.covered_by ?? null, covered_via: f.covered_via ?? null, equivalent_ids: [...(f.equivalent_ids ?? [])].sort(natural), proposed_equivalent: f.proposed_equivalent ?? null, proposed_covered_by: f.proposed_covered_by ?? null, legacy_id: f.legacy_id ?? null });
  const summary = summarizeGaps(findings);
  const suggested = suggestedGaps(findings);
  const counted = findings.filter((f) => !f.low_confidence && !f.context_only && f.review !== "reject" && (f.novelty === "NEW_FOR_COMPONENT" || f.novelty === "NEW_TO_MODEL"));
  const distinctGaps = [...new Set(counted.map(gapKey))].sort(natural).map((k) => {
    const g = counted.filter((f) => gapKey(f) === k);
    return { gap: k, novelty: g.some((f) => f.novelty === "NEW_FOR_COMPONENT") ? "NEW_FOR_COMPONENT" : "NEW_TO_MODEL", items: [...new Set(g.map((f) => f.report.id))].sort(natural) };
  });
  const labelCounts = (fs: GapFinding[]) => Object.fromEntries(["ALREADY_MODELLED", "COVERED_BY_EQUIVALENT", "NEW_FOR_COMPONENT", "NEW_TO_MODEL"].map((n) => [n, fs.filter((f) => f.novelty === n).length]));

  return {
    schema: "maribly-replay-output/2",
    inputs: {
      items: items.length, components: inputs.components.length, edges: inputs.edges.length,
      kb: inputs.kb.map((k) => ({ framework: k.framework, version: k.version, techniques: k.techniques.length, names_included: k.names_included })).sort(byKey((k) => k.framework)),
      baseline_rows: inputs.baseline.length, baseline_records: inputs.baseline.reduce((s, r) => s + r.records, 0),
      baseline_ids_not_in_kb: [...unresolved].sort(natural),
      baseline_fingerprint: baselineFingerprint(inputs.baseline),
      research_baseline_sha256: baselineFingerprint(researchBaseline(inputs.baseline)).sha256,
      kb_fingerprint: kbFingerprint(kbRows),
      equivalences: { curated: curated.length, same_name: names.length },
    },
    items: perItem,
    findings: {
      qualified: findings.map(finding).sort(byKey((f) => `${f.item}|${f.component_id}|${f.framework}|${f.technique}`)),
      label_counts_qualified: labelCounts(findings),
      label_counts_including_low_confidence: labelCounts(allFindings),
    },
    gaps: {
      summary,
      by_status: Object.fromEntries(["candidate", "confirmed", "dismissed", "not_counted"].map((st) => [st, findings.filter((f) => gapStatus(f) === st).length])),
      distinct: distinctGaps,
      suggested: [...suggested.entries()].map(([gap, sources]) => ({ gap, sources })).sort(byKey((s) => s.gap)),
    },
  };
}
export type ReplayOutput = ReturnType<typeof replay>;

/** JSON with object keys sorted, for stable hashing and byte-for-byte comparison. */
export function canonicalJson(value: unknown): string {
  const norm = (v: unknown): unknown => Array.isArray(v) ? v.map(norm) : v && typeof v === "object"
    ? Object.fromEntries(Object.keys(v as Record<string, unknown>).sort().map((k) => [k, norm((v as Record<string, unknown>)[k])])) : v;
  return `${JSON.stringify(norm(value), null, 2)}\n`;
}
