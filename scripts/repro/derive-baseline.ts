/**
 * Derives repro/inputs/baseline/baseline-pasta-v1.0.3.csv from the PASTA baseline replication package.
 *
 *   bun scripts/repro/derive-baseline.ts --package <path to the unzipped replication package v1.0.3>
 *   bun scripts/repro/derive-baseline.ts --package <dir> --keep-emb3d-names   # private check only, see below
 *
 * By default the EMB3D threat names in the consequence column are replaced by EMB3D_NAME_WITHHELD (dataset 1.2.0 on),
 * because the EMB3D Terms of Use do not permit redistributing them. --keep-emb3d-names writes the unredacted table to
 * repro/local/ (git-ignored) instead, for comparing with the private archive; it never touches repro/inputs.
 *
 * The package's own MANIFEST.sha256 is checked for the input file before anything is derived, and the result
 * is checked against the per-component risk summaries stored in data/architecture.json (34 components).
 * See repro/inputs/baseline/README.md for the derivation rules and the licence (CC BY 4.0).
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArchitecture } from "../../src/lib/architecture-parse";
import { baselineToCsv, componentRiskCounts, deriveBaseline, EMB3D_NAME_WITHHELD, parseRetainedRiskInstances, withholdEmb3dNames } from "../../src/lib/baselineDerive";

const INPUT = "data/02_risk/retained_risk_instances.csv";
const arg = (name: string) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const pkg = arg("--package");
if (!pkg || !existsSync(join(pkg, INPUT))) { console.error(`Usage: bun scripts/repro/derive-baseline.ts --package <dir containing ${INPUT}>`); process.exit(2); }

const bytes = readFileSync(join(pkg, INPUT));
const digest = createHash("sha256").update(bytes).digest("hex");
const manifest = readFileSync(join(pkg, "MANIFEST.sha256"), "utf8");
const listed = manifest.split("\n").map((l) => l.trim().split(/\s+/)).find((p) => p[1] === INPUT)?.[0];
if (listed !== digest) { console.error(`${INPUT}: SHA-256 ${digest} does not match the package manifest (${listed ?? "missing"})`); process.exit(1); }

const arch = parseArchitecture(readFileSync("repro/inputs/architecture.json", "utf8"));
const idByName = new Map(arch.components.map((c) => [c.name, c.id]));
const instances = parseRetainedRiskInstances(bytes.toString("utf8"));
const keepNames = process.argv.includes("--keep-emb3d-names");
const derived = deriveBaseline(instances, idByName);
const rows = keepNames ? derived : withholdEmb3dNames(derived);

const counts = componentRiskCounts(rows);
const mismatches = arch.components.filter((c) => {
  const k = counts.get(c.id);
  return !k || k.distinct_threats !== c.risk_summary.distinct_threats || k.risk_records !== c.risk_summary.risk_records || Math.abs(k.max_residual_risk - (c.risk_summary.max_residual_risk ?? NaN)) > 5e-4 + 1e-9; // architecture.json stores this rounded to 3 decimals
}).map((c) => c.id);

const csv = baselineToCsv(rows);
const outPath = keepNames ? "repro/local/baseline-pasta-v1.0.3-with-emb3d-names.csv" : "repro/inputs/baseline/baseline-pasta-v1.0.3.csv";
mkdirSync(outPath.slice(0, outPath.lastIndexOf("/")), { recursive: true });
writeFileSync(outPath, csv);
const report = {
  package: { version: "1.0.3", doi: "10.5281/zenodo.23159723", licence: "CC-BY-4.0", input: INPUT, input_sha256: digest },
  retained_risk_instances: instances.length, baseline_rows: rows.length, records_sum: rows.reduce((s, r) => s + r.records, 0),
  rows_by_framework: Object.fromEntries([...new Set(rows.map((r) => r.framework))].sort().map((f) => [f, rows.filter((r) => r.framework === f).length])),
  pairs_with_several_consequences: rows.filter((r) => r.consequence.includes("; ")).length,
  emb3d_consequence: keepNames ? "EMB3D threat names as in the package (private check; not redistributed)" : `replaced by "${EMB3D_NAME_WITHHELD}" in all ${rows.filter((r) => r.framework === "EMB3D").length} EMB3D rows`,
  components_checked: arch.components.length, components_mismatching_architecture: mismatches,
  output: outPath, output_sha256: createHash("sha256").update(csv).digest("hex"),
  // The table before the EMB3D names were withheld (datasets up to 1.1.1; kept in the private development archive only).
  unredacted_sha256: createHash("sha256").update(baselineToCsv(derived)).digest("hex"),
};
if (!keepNames) writeFileSync("repro/inputs/baseline/derivation.json", `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
if (mismatches.length) process.exit(1);
