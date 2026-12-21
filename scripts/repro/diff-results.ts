/**
 * Explains every difference between consecutive reference results of the reproducibility dataset:
 *   1.0.0 -> 1.1.x   expected/replay-output.json    -> expected/replay-output-v2.json  (expected/v1-to-v2-differences.json)
 *   1.1.x -> 1.2.0   expected/replay-output-v2.json -> current expected result        (expected/v2-to-v3-differences.json)
 *
 *   bun scripts/repro/diff-results.ts            # writes both differences files
 *   bun scripts/repro/diff-results.ts --check    # exit 1 if a committed file is out of date or a difference is unexplained
 */
import { readFileSync, writeFileSync } from "node:fs";
import { canonicalJson } from "../../src/lib/replay";
import { explainDifferences } from "../../src/lib/replayDiff";

const DIR = "repro";
const manifest = JSON.parse(readFileSync(`${DIR}/MANIFEST.json`, "utf8")) as { expected: { path: string }; previous_results: { path: string; dataset_version: string }[] };
const [v1, v2] = manifest.previous_results as [{ path: string; dataset_version: string }, { path: string; dataset_version: string }];
const selection = JSON.parse(readFileSync(`${DIR}/selection.json`, "utf8")) as { replaced?: { slug: string; reason: string }[] };
const read = (p: string) => JSON.parse(readFileSync(`${DIR}/${p}`, "utf8"));

export const pairs = [
  { file: "expected/v1-to-v2-differences.json", from: v1, to: { path: v2.path }, run: () => explainDifferences(read(v1.path), read(v2.path), selection.replaced ?? []) },
  { file: "expected/v2-to-v3-differences.json", from: v2, to: { path: manifest.expected.path }, run: () => explainDifferences(read(v2.path), read(manifest.expected.path), [], { compareInputs: true, emb3dWithheld: true }) },
];

let failed = false;
for (const p of pairs) {
  const out = canonicalJson({ from: { dataset_version: p.from.dataset_version, path: p.from.path }, to: p.to, ...p.run() });
  const path = `${DIR}/${p.file}`;
  if (process.argv.includes("--check")) {
    const current = readFileSync(path, "utf8");
    const parsed = JSON.parse(out) as { unexplained: unknown[] };
    if (current !== out) { console.error(`${path} is out of date`); failed = true; }
    else if (parsed.unexplained.length) { console.error(`${path}: ${parsed.unexplained.length} unexplained differences`); failed = true; }
    else console.log(`${p.file}: up to date; every difference explained.`);
  } else {
    writeFileSync(path, out);
    console.log(`Written ${path}`);
  }
}
if (failed) process.exit(1);
