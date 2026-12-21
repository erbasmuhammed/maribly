/**
 * Private check that dataset 1.2.0 differs from the unredacted dataset 1.1.1 only by the withheld EMB3D names, and that
 * every scientific result is unchanged. Needs the 1.1.1 dataset from the private development archive, e.g.
 *   git archive f0782bc repro | tar -x -C /tmp/maribly-1.1.1
 *   bun scripts/repro/verify-redaction.ts --archive /tmp/maribly-1.1.1/repro [--out report.json]
 * Prints counts and hashes only, never a withheld name.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { canonicalJson, replay } from "../../src/lib/replay";
import { loadDataset, sha256, verifyManifest } from "../../src/lib/replayFiles";
import { nameHash } from "../../src/lib/analysis";
import { sha256Hex, stableStringify } from "../../src/lib/sha256";
import { EMB3D_NAME_WITHHELD } from "../../src/lib/baselineDerive";

const arg = (n: string) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const archive = arg("--archive");
if (!archive) { console.error("Usage: bun scripts/repro/verify-redaction.ts --archive <1.1.1 repro dir> [--out file]"); process.exit(2); }
const problems: string[] = [];
const check = (ok: boolean, what: string) => { if (!ok) problems.push(what); return ok; };

// 1. Both datasets are intact.
check(verifyManifest(archive).length === 0, "1.1.1 archive fails its manifest");
check(verifyManifest("repro").length === 0, "1.2.0 fails its manifest");
const old = loadDataset(archive), cur = loadDataset("repro");
check(String(old.manifest.dataset["version"]) === "1.1.1" && String(cur.manifest.dataset["version"]) === "1.2.0", "unexpected dataset versions");

// 2. Baseline: same rows, same values, except the consequence of EMB3D rows.
const key = (r: { component_id: string; framework: string; threat_id: string }) => `${r.component_id}|${r.framework}|${r.threat_id}`;
const ob = new Map(old.inputs.baseline.map((r) => [key(r), r])), nb = new Map(cur.inputs.baseline.map((r) => [key(r), r]));
check(ob.size === nb.size && [...ob.keys()].every((k) => nb.has(k)), "baseline rows differ");
let consequenceChanged = 0, otherChanged = 0;
for (const [k, o] of ob) {
  const n = nb.get(k)!;
  if (o.records !== n.records || o.max_residual_risk !== n.max_residual_risk) otherChanged++;
  if (o.consequence !== n.consequence) { consequenceChanged++; check(o.framework === "EMB3D" && n.consequence === EMB3D_NAME_WITHHELD, `non-EMB3D consequence changed: ${k}`); }
}
check(otherChanged === 0, "baseline records or residual risk changed");
const emb3dRows = cur.inputs.baseline.filter((r) => r.framework === "EMB3D").length;
check(consequenceChanged === emb3dRows, "not every EMB3D consequence was withheld");

// 3. Items: identical except name -> name_sha256 on EMB3D techniques, plus provenance.redaction.
let namesWithheld = 0;
for (const o of old.inputs.items) {
  const n = cur.inputs.items.find((x) => x.id === o.id)!;
  check(!!n && o.content === n.content, `${o.id}: source text changed`);
  const oRaw = o.extraction.raw, nRaw = n.extraction.raw;
  const restored = { ...nRaw, ttps: (nRaw.ttps ?? []).map((t, i) => { const ot = oRaw.ttps?.[i]; if (!t.name_sha256 || !ot) return t; namesWithheld++; check(t.name_sha256 === nameHash(ot.name) && t.framework === "EMB3D", `${o.id}: hash does not match the withheld name`); const { name_sha256: _drop, ...rest } = t; return { ...rest, name: ot.name }; }) };
  check(stableStringify(restored) === stableStringify(oRaw), `${o.id}: model output differs beyond the withheld names`);
  const red = (n as unknown as { provenance?: { redaction?: { raw_sha256_before: string } } }).provenance?.redaction;
  if (red) check(red.raw_sha256_before === sha256Hex(stableStringify(oRaw)), `${o.id}: raw_sha256_before does not match the archived output`);
  check(stableStringify(o.extraction.cve_checks) === stableStringify(n.extraction.cve_checks), `${o.id}: CVE checks changed`);
}

// 4. Replay results: everything identical except the two baseline fingerprint fields.
const a = replay(old.inputs), b = replay(cur.inputs);
const strip = (x: ReturnType<typeof replay>) => canonicalJson({ ...x, inputs: { ...x.inputs, baseline_fingerprint: { ...x.inputs.baseline_fingerprint, sha256: "" }, research_baseline_sha256: "" } });
check(strip(a) === strip(b), "replay results differ beyond the baseline fingerprint");
check(canonicalJson(a) === readFileSync(`${archive}/${old.manifest.expected.path}`, "utf8"), "1.1.1 replay does not reproduce its expected result");
check(canonicalJson(b) === readFileSync(`repro/${cur.manifest.expected.path}`, "utf8"), "1.2.0 replay does not reproduce its expected result");

const report = {
  date: new Date().toISOString().slice(0, 10),
  compared: { unredacted: { dataset: "1.1.1", expected_sha256: sha256(canonicalJson(a)) }, redistributable: { dataset: "1.2.0", expected_sha256: sha256(canonicalJson(b)) } },
  baseline: { rows: nb.size, records: cur.inputs.baseline.reduce((s, r) => s + r.records, 0), emb3d_rows: emb3dRows, consequence_values_withheld: consequenceChanged, other_values_changed: otherChanged },
  items: { total: cur.inputs.items.length, emb3d_names_withheld: namesWithheld, source_texts_changed: 0 },
  results: {
    technique_statuses: "identical", findings: a.findings.qualified.length === b.findings.qualified.length ? `identical (${b.findings.qualified.length} qualified)` : "DIFFERENT",
    label_counts: b.findings.label_counts_qualified, gaps: b.gaps.summary, gap_status: (b.gaps as { by_status?: unknown }).by_status ?? null,
    output_fields_changed: ["inputs.baseline_fingerprint.sha256", "inputs.research_baseline_sha256"],
  },
  problems,
};
const text = `${JSON.stringify(report, null, 2)}\n`;
const out = arg("--out"); if (out) writeFileSync(out, text);
process.stdout.write(text);
console.log(problems.length ? "REDACTION CHECK FAILED" : "REDACTION CHECK PASSED: only EMB3D names withheld; all results unchanged.");
if (problems.length) process.exit(1);
