// The illustrative use-case pages are generated from the frozen dataset and must not drift from it.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { replay } from "@/lib/replay";
import { loadDataset } from "@/lib/replayFiles";
import { renderUseCase, USE_CASES } from "@/lib/useCaseReport";

describe("illustrative use cases", { timeout: 30_000 }, () => {
  const { inputs, manifest } = loadDataset(join(process.cwd(), "repro"));
  const out = replay(inputs);
  for (const u of USE_CASES) {
    it(`use case ${u.n} (${u.item}) matches its committed page`, () => {
      const item = inputs.items.find((i) => i.id === u.item)!;
      const page = renderUseCase({ n: u.n, note: u.note, item, out, components: inputs.components, baseline: inputs.baseline, datasetVersion: String(manifest.dataset["version"]), expectedSha: manifest.expected.sha256 });
      expect(page).toBe(readFileSync(join(process.cwd(), u.file), "utf8"));
    });
  }
  it("shows the full path from AI output to candidate gap, and never calls a candidate confirmed", () => {
    for (const u of USE_CASES) {
      const page = readFileSync(join(process.cwd(), u.file), "utf8");
      for (const h of ["## 1. Input", "## 2. AI extraction", "## 3. Deterministic validation", "## 4. Architecture mapping", "## 5. Comparison with the baseline", "## 6. Candidate gaps"]) expect(page).toContain(h);
      expect(page).toContain("not a confirmed threat");
      expect(page).not.toMatch(/Status: \*confirmed\*/);
    }
  });
});
