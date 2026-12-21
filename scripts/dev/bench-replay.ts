/**
 * Technical evaluation of the offline replay: execution time and output determinism. Prints JSON; measurements
 * depend on the machine and are reported with it (docs/technical-evaluation.md).
 *   bun scripts/dev/bench-replay.ts [--runs 50] [--permutations 100]
 */
import { stats } from "../../src/lib/benchmarkStats";
import { cpus, platform, release, totalmem } from "node:os";
import { canonicalJson, replay } from "../../src/lib/replay";
import { loadDataset, sha256, verifyManifest } from "../../src/lib/replayFiles";
import { validate } from "../../src/lib/analysis";
import { kbEntries } from "../../src/lib/replay";

const arg = (n: string, d: number) => { const i = process.argv.indexOf(n); return i > 0 ? Number(process.argv[i + 1]) : d; };
const RUNS = arg("--runs", 50), PERMS = arg("--permutations", 100);
const t = () => performance.now();
// Seeded PRNG (mulberry32) so the permutation test is itself reproducible.
const rng = (seed: number) => () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
const shuffle = <T,>(xs: T[], r: () => number) => { const a = [...xs]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; } return a; };

let t0 = t(); const problems = verifyManifest("repro"); const verifyMs = t() - t0;
t0 = t(); const { inputs, manifest } = loadDataset("repro"); const loadMs = t() - t0;
const reference = manifest.expected.sha256;
for (let i = 0; i < 5; i++) replay(inputs); // warm-up
const times: number[] = []; const hashes = new Set<string>();
for (let i = 0; i < RUNS; i++) { const a = t(); const out = canonicalJson(replay(inputs)); times.push(t() - a); hashes.add(sha256(out)); }
const r = rng(20261020); const permHashes = new Set<string>();
for (let i = 0; i < PERMS; i++) permHashes.add(sha256(canonicalJson(replay({ ...inputs, items: shuffle(inputs.items, r), baseline: shuffle(inputs.baseline, r), kb: shuffle(inputs.kb, r), components: shuffle(inputs.components, r), edges: shuffle(inputs.edges, r) }))));
// Per-item validation time (validation is the only step that scans the source text).
const kbRows = kbEntries(inputs.kb); const kbMap = new Map(kbRows.map((k) => [`${k.framework}|${k.technique_id}`, k])); const ids = new Set(inputs.components.map((c) => c.id));
const perItem = inputs.items.map((it) => { const cves = new Map(Object.entries(it.extraction.cve_checks)); const xs: number[] = []; for (let i = 0; i < 20; i++) { const a = t(); validate(it.extraction.raw, it.content, ids, kbMap, cves); xs.push(t() - a); } return { item: it.id, chars: it.content.length, median_ms: stats(xs).median }; });
console.log(JSON.stringify({
  machine: { runtime: `bun ${Bun.version}`, platform: `${platform()} ${release()}`, cpu: cpus()[0]?.model ?? "unknown", cores: cpus().length, memory_gb: +(totalmem() / 2 ** 30).toFixed(1) },
  dataset: { version: manifest.dataset["version"], items: inputs.items.length, baseline_rows: inputs.baseline.length, kb_techniques: kbRows.length },
  manifest_verification: { problems: problems.length, ms: +verifyMs.toFixed(2) }, load_ms: +loadMs.toFixed(2),
  replay_ms: stats(times),
  replay_samples_ms: times,
  quantile_method: "linear interpolation at (n - 1) * p (type 7)",
  determinism: { repeated_runs: RUNS, distinct_output_hashes: hashes.size, equals_expected: hashes.has(reference) && hashes.size === 1, permutations: PERMS, distinct_hashes_under_permutation: permHashes.size, permutation_equals_expected: permHashes.has(reference) && permHashes.size === 1 },
  validation_per_item: perItem,
}, null, 2));
