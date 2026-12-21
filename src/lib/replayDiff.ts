// Classifies every difference between two replay outputs, so a corrected reference result never silently replaces
// an earlier one. Pure; used by scripts/repro/diff-results.ts and src/test/replay.test.ts.
type Ttp = { framework: string; id: string; status: string | null; evidence_verified: boolean; evidence_status?: string | null; name_check?: string | null };
type Cve = { id: string; status: string | null; evidence_verified: boolean; evidence_status?: string | null };
type Dc = { component_id: string; component_known: boolean | null; evidence_verified: boolean; evidence_status?: string | null };
type Item = { id: string; ttps: Ttp[]; cves: Cve[]; direct_components: Dc[]; threat_components: string[] };
type Finding = { item: string; component_id: string; framework: string; technique: string; novelty: string; covered_by: string | null; proposed_equivalent?: string | null };
type Output = { items: Item[]; findings: { qualified: Finding[] }; gaps: { summary: Record<string, number> }; inputs?: Record<string, unknown> };
export type Difference = { kind: string; item: string; key: string; before: unknown; after: unknown; cause: string };

const CAUSE = {
  replaced: "input: item replaced in dataset 1.1.0 (redistribution rights)",
  evidence: "rule B: a quote must be at least 5 words and 20 characters (identifiers excepted for CVEs)",
  name: "rule A: technique names must match exactly (or as parent: sub-technique); empty names rejected",
  emb3d: "rule A: EMB3D names verified through name hashes instead of passing unchecked",
  cve: "rule D: only NVD-confirmed CVEs count; UNCHECKED is not validity",
  equivalence: "rule C: a model-proposed ICS equivalent no longer establishes baseline coverage",
  cascade: "consequence of a technique, component or CVE change in the same item",
  withheld: "input: dataset 1.2.0 withholds EMB3D threat names; the baseline fingerprint covers the consequence column, where they were replaced",
};

/** Flattens a JSON value into path -> scalar, for comparing the replay output's `inputs` block. */
const flatten = (v: unknown, path = "", out: Record<string, unknown> = {}): Record<string, unknown> => {
  if (Array.isArray(v)) v.forEach((x, i) => flatten(x, `${path}[${i}]`, out));
  else if (v && typeof v === "object") for (const k of Object.keys(v as object).sort()) flatten((v as Record<string, unknown>)[k], path ? `${path}.${k}` : k, out);
  else out[path] = v;
  return out;
};
const BASELINE_FINGERPRINT_FIELDS = new Set(["baseline_fingerprint.sha256", "research_baseline_sha256"]);

const fkey = (f: Finding) => `${f.item}|${f.component_id}|${f.framework}|${f.technique}`;

/** `compareInputs` (used from dataset 1.2.0 on) also lists differences in the replay output's `inputs` block; the
 * 1.0.0 -> 1.1.x comparison keeps the original behaviour, so its committed differences file stays reproducible. */
export function explainDifferences(before: Output, after: Output, replaced: { slug: string; reason: string }[], opts: { compareInputs?: boolean; emb3dWithheld?: boolean } = {}) {
  const diffs: Difference[] = [];
  if (opts.compareInputs) {
    const a = flatten(before.inputs ?? {}), b = flatten(after.inputs ?? {});
    const rowsSame = a["baseline_fingerprint.rows"] === b["baseline_fingerprint.rows"] && a["baseline_fingerprint.records"] === b["baseline_fingerprint.records"];
    for (const k of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort())
      if (a[k] !== b[k]) diffs.push({ kind: "inputs", item: "", key: k, before: a[k] ?? "absent", after: b[k] ?? "absent", cause: opts.emb3dWithheld && rowsSame && BASELINE_FINGERPRINT_FIELDS.has(k) ? CAUSE.withheld : "unexplained" });
  }
  const b = new Map(before.items.map((i) => [i.id, i])), a = new Map(after.items.map((i) => [i.id, i]));
  const removed = [...b.keys()].filter((k) => !a.has(k)), added = [...a.keys()].filter((k) => !b.has(k));
  for (const k of removed) diffs.push({ kind: "item", item: k, key: k, before: "present", after: "absent", cause: replaced.some((r) => r.slug === k) ? CAUSE.replaced : "unexplained" });
  for (const k of added) diffs.push({ kind: "item", item: k, key: k, before: "absent", after: "present", cause: removed.length ? CAUSE.replaced : "unexplained" });
  const changedItems = new Set<string>();
  for (const [id, x] of b) {
    const y = a.get(id); if (!y) continue;
    for (const t1 of x.ttps) {
      const t2 = y.ttps.find((t) => t.framework === t1.framework && t.id === t1.id);
      if (!t2) { diffs.push({ kind: "technique", item: id, key: `${t1.framework}|${t1.id}`, before: t1.status, after: "absent", cause: "unexplained" }); continue; }
      if (t1.status !== t2.status) {
        changedItems.add(id);
        diffs.push({ kind: "technique.status", item: id, key: `${t1.framework}|${t1.id}`, before: t1.status, after: t2.status, cause: t2.name_check === "hash" || t1.framework === "EMB3D" ? CAUSE.emb3d : ["NAME_MISMATCH", "NAME_MISSING", "NAME_UNVERIFIED"].includes(t2.status ?? "") ? CAUSE.name : "unexplained" });
      }
      if (t1.evidence_verified !== t2.evidence_verified) {
        changedItems.add(id);
        diffs.push({ kind: "technique.evidence", item: id, key: `${t1.framework}|${t1.id}`, before: t1.evidence_verified, after: t2.evidence_status ?? t2.evidence_verified, cause: t2.evidence_status === "TOO_SHORT" ? CAUSE.evidence : "unexplained" });
      }
    }
    for (const c1 of x.cves) {
      const c2 = y.cves.find((c) => c.id === c1.id);
      if (!c2) continue;
      if (c1.evidence_verified !== c2.evidence_verified) { changedItems.add(id); diffs.push({ kind: "cve.evidence", item: id, key: c1.id, before: c1.evidence_verified, after: c2.evidence_status ?? c2.evidence_verified, cause: c2.evidence_status === "TOO_SHORT" ? CAUSE.evidence : "unexplained" }); }
      if (c1.status !== c2.status) { changedItems.add(id); diffs.push({ kind: "cve.status", item: id, key: c1.id, before: c1.status, after: c2.status, cause: CAUSE.cve }); }
    }
    for (const d1 of x.direct_components) {
      const d2 = y.direct_components.find((d) => d.component_id === d1.component_id);
      if (d2 && d1.evidence_verified !== d2.evidence_verified) { changedItems.add(id); diffs.push({ kind: "component.evidence", item: id, key: d1.component_id, before: d1.evidence_verified, after: d2.evidence_status ?? d2.evidence_verified, cause: d2.evidence_status === "TOO_SHORT" ? CAUSE.evidence : "unexplained" }); }
    }
    if (JSON.stringify(x.threat_components) !== JSON.stringify(y.threat_components))
      diffs.push({ kind: "threat_components", item: id, key: id, before: x.threat_components, after: y.threat_components, cause: changedItems.has(id) ? CAUSE.cascade : "unexplained" });
  }
  const fb = new Map(before.findings.qualified.map((f) => [fkey(f), f])), fa = new Map(after.findings.qualified.map((f) => [fkey(f), f]));
  for (const [k, f] of fb) {
    const g = fa.get(k);
    if (!g) { diffs.push({ kind: "finding", item: f.item, key: k, before: f.novelty, after: "absent", cause: removed.includes(f.item) ? CAUSE.replaced : changedItems.has(f.item) ? CAUSE.cascade : "unexplained" }); continue; }
    if (f.novelty !== g.novelty || f.covered_by !== g.covered_by)
      diffs.push({ kind: "finding.novelty", item: f.item, key: k, before: f.novelty, after: g.novelty, cause: f.novelty === "COVERED_BY_EQUIVALENT" && g.proposed_equivalent ? CAUSE.equivalence : changedItems.has(f.item) ? CAUSE.cascade : "unexplained" });
  }
  for (const [k, g] of fa) if (!fb.has(k)) diffs.push({ kind: "finding", item: g.item, key: k, before: "absent", after: g.novelty, cause: added.includes(g.item) ? CAUSE.replaced : changedItems.has(g.item) ? CAUSE.cascade : "unexplained" });
  const summaryChanges = Object.fromEntries(Object.keys({ ...before.gaps.summary, ...after.gaps.summary }).filter((k) => before.gaps.summary[k] !== after.gaps.summary[k]).map((k) => [k, { before: before.gaps.summary[k], after: after.gaps.summary[k] }]));
  diffs.sort((p, q) => (p.item + p.kind + p.key < q.item + q.kind + q.key ? -1 : 1));
  const byCause: Record<string, number> = {};
  for (const d of diffs) byCause[d.cause] = (byCause[d.cause] ?? 0) + 1;
  return { differences: diffs, by_cause: byCause, gap_summary_changes: summaryChanges, unexplained: diffs.filter((d) => d.cause === "unexplained") };
}
