/**
 * Writes the illustrative use-case pages from the frozen dataset.
 *   bun scripts/repro/use-case.ts            # both use cases
 *   bun scripts/repro/use-case.ts <item-id>  # one item (printed to stdout if it is not one of the documented use cases)
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { replay } from "../../src/lib/replay";
import { loadDataset } from "../../src/lib/replayFiles";
import { renderUseCase, USE_CASES } from "../../src/lib/useCaseReport";


const { inputs, manifest } = loadDataset("repro");
const out = replay(inputs);
const ctx = (n: number, id: string) => {
  const item = inputs.items.find((i) => i.id === id);
  if (!item) throw new Error(`Unknown item ${id}`);
  return { n, item, out, components: inputs.components, baseline: inputs.baseline, datasetVersion: String(manifest.dataset["version"]), expectedSha: manifest.expected.sha256 };
};
const want = process.argv[2];
mkdirSync("docs/use-cases", { recursive: true });
for (const u of USE_CASES) if (!want || want === u.item) { writeFileSync(u.file, renderUseCase({ ...ctx(u.n, u.item), note: u.note })); console.log(`Written ${u.file}`); }
if (want && !USE_CASES.some((u) => u.item === want)) process.stdout.write(renderUseCase(ctx(0, want)));
