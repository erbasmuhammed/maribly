/**
 * Measures how the Phase 2 validation corrections change results on a Maribly dataset export, without any AI call.
 * Prints aggregate counts only (no source text), for docs/scientific-validation.md.
 *
 *   bun scripts/repro/correction-impact.ts --export <maribly-dataset-YYYY-MM-DD.json>
 *
 * "Stored" = the validation flags production stored at extraction time (pre-Phase-2 rules, KB of that day).
 * "Revalidated" = the same stored model output validated again with the current rules against the pinned KB in
 * repro/inputs/kb and the CVE statuses production recorded. Both are compared with the derived PASTA baseline.
 */
import { readFileSync } from "node:fs";
import { buildNoveltyIndex, makeResolver, validate, type Extraction, type Validated } from "../../src/lib/analysis";
import { collectGapFindings, summarizeGaps, type GapFinding } from "../../src/lib/gapSummary";
import { crosswalkFromRows, sameNameEquivalences } from "../../src/lib/kbParse";
import { kbEntries, type KbCompact } from "../../src/lib/replay";
import { architectureComponents } from "../../src/lib/replayFiles";
import { parseKnownThreats } from "../../src/lib/architecture-parse";

const arg = (n: string) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const exportPath = arg("--export");
if (!exportPath) { console.error("Usage: bun scripts/repro/correction-impact.ts --export <dataset export JSON>"); process.exit(2); }
type Exp = { reports: { id: string; source: string; title: string; url: string | null; published_date: string | null; content: string; created_at: string; is_synthetic?: boolean }[]; extractions: { id: string; report_id: string; model: string; created_at: string; raw: Extraction; validated: Validated }[] };
const d = JSON.parse(readFileSync(exportPath, "utf8")) as Exp;
const R = "repro/inputs/";
const kb = ["attack-enterprise-v20.0.json", "attack-ics-v20.0.json", "atlas-v2026.09.json", "emb3d-v2.0.1-ids.json"].map((f) => JSON.parse(readFileSync(R + "kb/" + f, "utf8")) as KbCompact);
const kbRows = kbEntries(kb);
const kbMap = new Map(kbRows.map((k) => [`${k.framework}|${k.technique_id}`, k]));
const { components } = architectureComponents(readFileSync(R + "architecture.json", "utf8"));
const ids = new Set(components.map((c) => c.id));
const baseline = parseKnownThreats(readFileSync(R + "baseline/baseline-pasta-v1.0.3.csv", "utf8"));
const resolve = makeResolver(crosswalkFromRows(kbRows), new Set(kbMap.keys()));
const curated = JSON.parse(readFileSync(R + "equivalences-curated.json", "utf8")) as { enterprise_id: string; ics_id: string; relation: string; source: string; notes?: string }[];
const nov = { ...buildNoveltyIndex(baseline, resolve), resolve, equiv: [...curated.map((e) => ({ ...e, notes: e.notes ?? "" })), ...sameNameEquivalences(kbRows).map((e) => ({ ...e, notes: "" }))] };

const reports = d.reports.filter((r) => !r.is_synthetic);
const rep = new Map(reports.map((r) => [r.id, r]));
const ex = d.extractions.filter((e) => rep.has(e.report_id));
const count = <T,>(xs: T[], f: (x: T) => boolean) => xs.filter(f).length;
const stored = ex.map((e) => ({ ...e, propagation: [] }));
const revalidated = ex.map((e) => {
  const cves = new Map((e.validated.cves ?? []).map((c) => [c.id, { status: c.status ?? "UNCHECKED", description: c.nvd_description ?? null }]));
  return { ...e, propagation: [], validated: validate(e.raw, rep.get(e.report_id)!.content, ids, kbMap, cves) };
});
const ttps = (xs: typeof stored) => xs.flatMap((e) => e.validated.ttps);
const st = ttps(stored), rv = ttps(revalidated);
const gaps = (xs: typeof stored) => collectGapFindings(xs, reports, [], nov);
const gStored = gaps(stored), gRev = gaps(revalidated);
const proposalOnly = (fs: GapFinding[]) => count(fs, (f) => !!f.proposed_covered_by && f.novelty !== "COVERED_BY_EQUIVALENT" && f.novelty !== "ALREADY_MODELLED");

console.log(JSON.stringify({
  corpus: { reports_analysed: ex.length, synthetic_excluded: d.reports.length - reports.length },
  techniques: {
    total: rv.length,
    stored_valid: count(st, (t) => t.status === "VALID"), revalidated_valid: count(rv, (t) => t.status === "VALID"),
    revalidated_by_status: Object.fromEntries([...new Set(rv.map((t) => t.status ?? "none"))].sort().map((s) => [s, count(rv, (t) => (t.status ?? "none") === s)])),
    emb3d_name_checked_by_hash: count(rv, (t) => t.name_check === "hash"),
    stored_quote_verified: count(st, (t) => t.evidence_verified === true), revalidated_quote_verified: count(rv, (t) => t.evidence_verified === true),
    revalidated_quote_too_short: count(rv, (t) => t.evidence_status === "TOO_SHORT"),
  },
  components: {
    total: revalidated.reduce((s, e) => s + e.validated.direct_components.length, 0),
    revalidated_quote_too_short: revalidated.reduce((s, e) => s + count(e.validated.direct_components, (c) => c.evidence_status === "TOO_SHORT"), 0),
  },
  cves: {
    total: revalidated.reduce((s, e) => s + e.validated.cves.length, 0),
    by_verdict: Object.fromEntries(["VALID", "INVALID", "UNCHECKED"].map((v) => [v, revalidated.reduce((s, e) => s + count(e.validated.cves, (c) => c.verdict === v), 0)])),
    revalidated_quote_too_short: revalidated.reduce((s, e) => s + count(e.validated.cves, (c) => c.evidence_status === "TOO_SHORT"), 0),
  },
  gaps_against_derived_baseline: {
    from_stored_validation: summarizeGaps(gStored), from_revalidation: summarizeGaps(gRev),
    findings_where_only_the_model_proposal_would_give_coverage: { stored: proposalOnly(gStored), revalidated: proposalOnly(gRev) },
  },
}, null, 2));
// Per-technique agreement between the stored and the revalidated status (same order: validate keeps the model's order).
const pairs = ex.map((e, i) => [e.validated.ttps, revalidated[i]!.validated.ttps] as const);
const statusChanges = pairs.flatMap(([a, b]) => a.map((t) => [t, b.find((x) => x.framework === t.framework && x.id === t.id)] as const)).filter(([a, b]) => a.status !== b?.status);
console.log(JSON.stringify({ technique_status_changes: statusChanges.map(([a, b]) => `${a.framework}|${a.id}: ${a.status} -> ${b?.status}`) }));
