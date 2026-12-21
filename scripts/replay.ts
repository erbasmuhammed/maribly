/**
 * Offline replay of Maribly's deterministic analysis on a frozen dataset (default: repro/).
 * No AI key, no Supabase, no network.
 *
 *   bun run replay                              # verify input hashes, replay, compare with repro/expected/replay-output-v3.json
 *   bun scripts/replay.ts --matching names --out names.json   # full (default), names, curated or identifiers
 *   bun scripts/replay.ts --out result.json     # also write the replay output
 *   bun scripts/replay.ts --baseline my.csv     # replay against your own baseline (no comparison with the expected file)
 *   bun scripts/replay.ts --emb3d-full repro/local/emb3d-v2.0.1-full.json
 *                                               # use a locally built EMB3D file with names (see scripts/repro/build-kb.ts)
 *   bun scripts/replay.ts --write-expected      # maintainers: regenerate the expected file (then run scripts/repro/manifest.ts)
 *
 * Exit codes: 0 = reproduced (or written), 1 = output differs from the expected file, 2 = input or usage error.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { canonicalJson, matchingModes, replay } from "../src/lib/replay";
import { loadDataset, sha256, verifyManifest } from "../src/lib/replayFiles";

const args = process.argv.slice(2);
const opt = (name: string) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const dir = opt("--dataset") ?? "repro";
const baselinePath = opt("--baseline");
const out = opt("--out");
const writeExpected = args.includes("--write-expected");
const emb3dFull = opt("--emb3d-full");

const requestedMode = args.includes("--matching") ? opt("--matching") : "full";
const matching = matchingModes.find(m => m === requestedMode);
if (!matching || args.filter(a => a === "--matching").length > 1 || args.some(a => a.startsWith("--matching="))) {
  console.error("Supply --matching once with one of: " + matchingModes.join(", "));
  process.exit(2);
}
if (matching !== "full" && (writeExpected || emb3dFull)) {
  console.error("Alternate matching requires a separate output and the packaged catalog.");
  process.exit(2);
}

const problems = verifyManifest(dir).filter((p) => !(writeExpected && p.startsWith("expected/")));
if (problems.length && !args.includes("--no-verify")) {
  console.error(`Input verification failed (${problems.length}):\n  ${problems.join("\n  ")}`);
  process.exit(2);
}
const { inputs, manifest } = loadDataset(dir, baselinePath ? { baselinePath } : {});
if (out && resolve(out) === resolve(dir, manifest.expected.path)) {
  console.error("Use a separate output file. Reference updates require --write-expected.");
  process.exit(2);
}
if (emb3dFull) inputs.kb = inputs.kb.map((k) => (k.framework === "EMB3D" ? (JSON.parse(readFileSync(emb3dFull, "utf8")) as typeof k) : k));
const result = replay(inputs, matching);
console.log("Matching rules: " + matching);
const text = canonicalJson(result);

console.log(`Dataset ${String(manifest.dataset["name"])} v${String(manifest.dataset["version"])}: ${inputs.items.length} items, ${inputs.components.length} components, baseline ${inputs.baseline.length} rows${baselinePath ? ` (from ${baselinePath})` : ""}`);
console.log(`KB: ${result.inputs.kb.map((k) => `${k.framework} ${k.version}`).join(", ")}`);
console.log(`Findings (qualified): ${JSON.stringify(result.findings.label_counts_qualified)}`);
console.log(`Distinct gaps: ${result.gaps.summary.total} (new for a part ${result.gaps.summary.newForComponent}, new threats ${result.gaps.summary.newToModel}); suggested: ${result.gaps.suggested.length}`);
console.log(`Output SHA-256: ${sha256(text)}`);
if (out) { writeFileSync(out, text); console.log(`Written to ${out}`); }

if (writeExpected) {
  writeFileSync(join(dir, manifest.expected.path), text);
  console.log(`Expected output written to ${join(dir, manifest.expected.path)}; now run: bun scripts/repro/manifest.ts`);
} else if (emb3dFull) {
  // With EMB3D names the only expected difference is official_name on EMB3D techniques and the names flag.
  const strip = (t: string) => t.split("\n").filter((l) => !/"(official_name|names_included)":/.test(l)).join("\n");
  const same = strip(readFileSync(join(dir, manifest.expected.path), "utf8")) === strip(text);
  console.log(same ? "Same statuses, labels and gaps as the expected result (only EMB3D names differ)." : "DIFFERENT from the expected result beyond EMB3D names.");
  if (!same) process.exit(1);
} else if (!baselinePath && matching === "full") {
  const expected = readFileSync(join(dir, manifest.expected.path), "utf8");
  if (expected === text) console.log("REPRODUCED: output is identical to the expected result.");
  else {
    const a = expected.split("\n"), b = text.split("\n");
    const i = a.findIndex((l: string, k: number) => l !== b[k]);
    console.error(`DIFFERENT from ${manifest.expected.path}; first difference at line ${i + 1}:\n  expected: ${a[i]}\n  got:      ${b[i]}`);
    process.exit(1);
  }
}
