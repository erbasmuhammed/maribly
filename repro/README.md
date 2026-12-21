# Frozen illustrative dataset and offline replay

This folder lets anyone reproduce Maribly's **deterministic** analysis without AI keys, a Supabase project or network access:

- validation of stored LLM output against pinned MITRE knowledge bases;
- quote and component checks;
- dependency propagation;
- baseline novelty labels;
- gap aggregation.

```sh
bun install
bun run replay        # verifies every input hash, replays, and compares with expected/replay-output.json
bun run test          # includes src/test/replay.test.ts
```

A successful run ends with `REPRODUCED: output is identical to the expected result.`

| Path | Content |
|---|---|
| `MANIFEST.json` | Every input file with role, licence, size and SHA-256, plus the expected output hash |
| `selection.json` | Which production items were frozen and why |
| `inputs/items/` | 12 items from public-domain or CC0 sources: stored source text, the unchanged stored LLM output, the model and build that produced it, CVE checks recorded at extraction time, and what production's validation stored |
| `inputs/kb/` | ATT&CK Enterprise and ICS v20.0 and ATLAS 2026.09 (IDs, names, tactics, deprecation), plus EMB3D 2.0.1 identifiers only, each pinned to an upstream commit and file hash; MITRE licence texts |
| `inputs/baseline/` | The 1,319-row baseline derived from the PASTA replication package v1.0.3 (CC BY 4.0), its derivation record and README |
| `inputs/architecture.json` | The 34-component, 41-edge reference architecture |
| `expected/replay-output.json` | Machine-readable expected result (canonical JSON, sorted keys) |

**What this dataset is not.** The 12 items were chosen to exercise each rule. They are not a sample of the corpus. Nothing here measures AI accuracy, and no prevalence or performance statistic may be computed from it. The LLM step itself is not re-run; its stored output is the input.

See [`docs/reproducibility.md`](../docs/reproducibility.md) for versions and hashes, the baseline derivation, licences, how to rebuild each input, and the remaining sources of nondeterminism.
