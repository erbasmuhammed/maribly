/**
 * Release check: no EMB3D threat name may appear in the repository, except the allow-listed identifiers in
 * release/emb3d-allowlist.json (words that are redistributable from ATT&CK or CWE), and never in an EMB3D-attributed
 * field. Names are found through their hashes (src/lib/emb3dNameScan.ts); the output shows identifiers, never names.
 *
 *   bun scripts/release/check-emb3d-names.ts [--root <dir>] [--json]
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { emb3dNameHashes, scanForNames } from "../../src/lib/emb3dNameScan";
import { EMB3D_NAME_WITHHELD } from "../../src/lib/baselineDerive";
import { parseKnownThreats } from "../../src/lib/architecture-parse";

const arg = (n: string) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const root = arg("--root") ?? ".";
const BINARY = /\.(png|jpe?g|gif|webp|ico|svg|woff2?|ttf|otf|pdf|zip|gz|lockb)$/i;
const SKIP = /^(node_modules|\.git|\.output|\.vercel|\.preview|\.wrangler|coverage|repro\/local)\//;

function files(): string[] {
  try { return execFileSync("git", ["-C", root, "ls-files"], { encoding: "utf8" }).split("\n").filter(Boolean); }
  catch { // not a git checkout: walk the directory
    const out: string[] = [];
    const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f), r = relative(root, p); if (SKIP.test(`${r}/`)) continue; statSync(p).isDirectory() ? walk(p) : out.push(r); } };
    walk(root); return out;
  }
}

const kbFile = readdirSync(join(root, "repro/inputs/kb")).find((f) => /^emb3d-.*-ids\.json$/.test(f));
if (!kbFile) { console.error("EMB3D knowledge-base file not found"); process.exit(2); }
const hashes = emb3dNameHashes(readFileSync(join(root, "repro/inputs/kb", kbFile), "utf8"));
const allow = new Map((JSON.parse(readFileSync(join(root, "release/emb3d-allowlist.json"), "utf8")) as { allowed: { technique: string; reason: string }[] }).allowed.map((a) => [a.technique, a.reason]));

const violations: string[] = [], allowed: Record<string, number> = {};
let scanned = 0;
for (const f of files()) {
  if (BINARY.test(f) || SKIP.test(f)) continue;
  const p = join(root, f);
  if (!existsSync(p)) continue;
  const text = readFileSync(p, "utf8");
  if (text.includes("\u0000")) continue;
  scanned++;
  for (const h of scanForNames(text, hashes)) {
    if (allow.has(h.technique)) allowed[h.technique] = (allowed[h.technique] ?? 0) + 1;
    else violations.push(`${f}:${h.line} ${h.technique}`);
  }
}
// EMB3D-attributed fields: always withheld, whatever the allowlist says.
const itemsDir = join(root, "repro/inputs/items");
for (const f of existsSync(itemsDir) ? readdirSync(itemsDir).filter((x) => x.endsWith(".json")) : []) {
  const it = JSON.parse(readFileSync(join(itemsDir, f), "utf8")) as { extraction: { raw: { ttps?: { framework: string; id: string; name?: string }[] } } };
  for (const t of it.extraction.raw.ttps ?? []) if (t.framework === "EMB3D" && t.name) violations.push(`repro/inputs/items/${f}: EMB3D ${t.id} name not withheld`);
}
const baselinePath = join(root, "repro/inputs/baseline/baseline-pasta-v1.0.3.csv");
const notWithheld = existsSync(baselinePath) ? parseKnownThreats(readFileSync(baselinePath, "utf8")).filter((r) => r.framework === "EMB3D" && r.consequence !== EMB3D_NAME_WITHHELD).length : 0;
if (notWithheld) violations.push(`repro/inputs/baseline/baseline-pasta-v1.0.3.csv: ${notWithheld} EMB3D rows with a consequence other than "${EMB3D_NAME_WITHHELD}"`);

const report = { root, files_scanned: scanned, emb3d_names_checked: hashes.size, allowed_occurrences: allowed, violations };
if (process.argv.includes("--json")) console.log(JSON.stringify(report, null, 2));
else {
  console.log(`Scanned ${scanned} text files for ${hashes.size} EMB3D names.`);
  for (const [t, n] of Object.entries(allowed)) console.log(`  allowed ${t} x${n}: ${allow.get(t)}`);
  for (const v of violations) console.log(`  VIOLATION ${v}`);
  console.log(violations.length ? `EMB3D NAME CHECK FAILED (${violations.length})` : "EMB3D NAME CHECK PASSED");
}
if (violations.length) process.exit(1);
