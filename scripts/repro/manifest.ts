/**
 * Writes repro/MANIFEST.json: every input file with its role, licence, size and SHA-256, plus the expected output.
 *   bun scripts/repro/manifest.ts
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { sha256, type Manifest, type ManifestFile } from "../../src/lib/replayFiles";

const DIR = "repro";
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });

const ATTACK = "MITRE ATT&CK Terms of Use, © 2026 The MITRE Corporation (inputs/kb/LICENSE-ATTACK.txt)";
function describe(path: string): Pick<ManifestFile, "role" | "licence" | "notes"> {
  if (path === "inputs/architecture.json") return { role: "architecture", licence: "CC BY 4.0 (derived from the PASTA baseline replication package v1.0.3, DOI 10.5281/zenodo.23159723)", notes: "Identical to data/architecture.json. Components, edges and layers unchanged since commit af9e59b; source metadata updated in dataset 1.1.1" };
  if (path.startsWith("inputs/kb/LICENSE")) return { role: "licence", licence: path.includes("ATTACK") ? ATTACK : "Apache License 2.0" };
  if (path.startsWith("inputs/kb/attack-")) return { role: "kb", licence: ATTACK };
  if (path.startsWith("inputs/kb/atlas-")) return { role: "kb", licence: "Apache License 2.0, Copyright 2021-2026 MITRE (inputs/kb/LICENSE-ATLAS.txt)" };
  if (path.startsWith("inputs/kb/emb3d-")) return { role: "kb", licence: "Identifiers and SHA-256 hashes of normalised names only; EMB3D names are not redistributed (EMB3D Terms of Use)" };
  if (path === "inputs/baseline/baseline-pasta-v1.0.3.csv") return { role: "baseline", licence: "CC BY 4.0 (derived from the PASTA baseline replication package v1.0.3, DOI 10.5281/zenodo.23159723)", notes: "Redistributable table: in all 441 EMB3D rows the consequence (the EMB3D threat name in the source package) is replaced by \"EMB3D threat name withheld\". Every other value is as derived from the package; see inputs/baseline/README.md and derivation.json (unredacted_sha256)." };
  if (path.startsWith("inputs/baseline/")) return { role: "documentation", licence: "CC BY 4.0" };
  if (path === "inputs/equivalences-curated.json") return { role: "equivalences", licence: "AGPL-3.0-or-later (part of Maribly)" };
  if (path.startsWith("inputs/items/")) {
    const it = JSON.parse(readFileSync(join(DIR, path), "utf8")) as { source: { licence: string } };
    return { role: "item", licence: `Source text: ${it.source.licence} Stored LLM output and metadata: AGPL-3.0-or-later (Maribly).` };
  }
  throw new Error(`No role for ${path}`);
}

const files = walk(join(DIR, "inputs")).map((p) => relative(DIR, p)).sort().map((path) => {
  const b = readFileSync(join(DIR, path));
  return { path, ...describe(path), bytes: b.length, sha256: sha256(b) };
});
const expected = "expected/replay-output-v3.json";
const manifest: Manifest = {
  schema: "maribly-repro-manifest/1",
  dataset: {
    name: "maribly-frozen-illustrative-dataset", version: "1.2.0", frozen_on: "2026-10-21",
    software_base_commit: "af9e59b6da0dd69ef7d7ac78e9efc10ed3f801fd",
    redistributable: true,
    changes_from_1_1_1: [
      "inputs/baseline/baseline-pasta-v1.0.3.csv: consequence of all 441 EMB3D rows replaced by \"EMB3D threat name withheld\" (no other column or row changed; unredacted SHA-256 b589d55d... recorded in derivation.json)",
      "inputs/items 01, 03, 05: name of each EMB3D technique in the stored model output replaced by name_sha256 (SHA-256 of the normalised name); provenance.redaction records the field and the SHA-256 of the output before withholding",
      "validation compares a withheld name through its hash, so every technique status, finding and gap is unchanged; only the baseline fingerprints in the replay output differ (expected/v2-to-v3-differences.json)",
      "datasets up to 1.1.1 contain EMB3D names and are kept only in the private development archive (manifest history/v1.1.1)",
    ],
    changes_from_1_1_0: [
      "metadata only: architecture source cites the replication package v1.0.3 (DOI) instead of v1.0.1, a dangling note reference is removed, and inputs/baseline/README.md documents the EMB3D names in the consequence column; components, edges, layers, baseline, items, knowledge bases and the expected output are unchanged (1.1.0 manifest kept in history/v1.1.0)",
    ],
    changes_from_1_0_0: [
      "item 02 replaced (CISA joint advisory AA25-343A -> arXiv 2610.06258 abstract): redistribution rights of co-sealing partner agencies not established",
      "licence statements of CISA, NVD and arXiv items made precise; source text and stored model output unchanged",
      "EMB3D compact KB carries SHA-256 hashes of normalised names, so names are verified without being redistributed",
      "expected output regenerated with the Phase 2 validation rules (replay-output/2); the 1.0.0 result is kept unchanged",
    ],
    purpose: "Reproduce Maribly's deterministic stages (knowledge-base validation, quote and component checks, propagation, novelty labels, gap aggregation) from stored LLM output without AI keys or a database. Not a representative sample; no accuracy or prevalence statistic may be derived from it.",
    replay_command: "bun run replay",
  },
  files,
  expected: { path: expected, sha256: sha256(readFileSync(join(DIR, expected))) },
  previous_results: [{
    dataset_version: "1.0.0", path: "expected/replay-output.json", sha256: "0fece98b6c208d207b3a8f49af5e4753fd447ed67da0f021e8be57e6d0ac141d",
    manifest: "history/v1.0.0/MANIFEST.json", produced_by_commit: "de2cf5755d5078fbb578c5d72aa65e3ac7aa549b",
    reproduce: "git checkout de2cf57 && bun install && bun run replay (development repository history; the 1.0.0 input item 02 is not part of later releases)",
    differences: "expected/v1-to-v2-differences.json (every difference with its cause; docs/scientific-validation.md)",
  }, {
    dataset_version: "1.1.1", path: "expected/replay-output-v2.json", sha256: "9f439b9bec12c2b675d3754db7c755d88ae160ea1824cd15ceb25576b3906140",
    manifest: "history/v1.1.1/MANIFEST.json", produced_by_commit: "f0782bcb303c7435b1e5c4d832762c81305c4c5f",
    reproduce: "development repository only: git checkout f0782bc && bun install && bun run replay (datasets 1.1.0 and 1.1.1 contain EMB3D names and are not redistributed)",
    differences: "expected/v2-to-v3-differences.json (every difference with its cause)",
  }],
};
writeFileSync(join(DIR, "MANIFEST.json"), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`MANIFEST.json: ${files.length} input files; expected output ${manifest.expected.sha256}`);
