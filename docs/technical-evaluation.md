# Technical evaluation

For the manuscript measurements, see [Maribly 1.1.0](https://github.com/erbasmuhammed/maribly/blob/f48564b60f91342d605a80fca601ea66cba144ed/RELEASE.md) and [the archived observations](evaluation-data/bench-replay-94ab715.json). The historical runs below document earlier development builds.

This page covers reproducibility, installation, automated testing, execution performance and deterministic output consistency. Every number below was measured on 2026-10-20 with the commands given. The raw outputs are in [`docs/evaluation-data/`](evaluation-data/).

**Later re-runs.** The same measurements were repeated twice. The results are in files next to the originals, which are unchanged:

- on the release candidate (commit `f0782bc`, software 1.1.0, dataset 1.1.1): the `*-rc1-2026-10-20.json` files;
- after the release cleanup (dataset 1.2.0): the `*-2026-10-21.json` files, summarised in section 6.
- on the release candidate merged with the later application changes (software 1.1.0, dataset 1.2.0): the `*-2026-11-06.json` files, summarised in section 7.

This page does **not** measure whether Maribly's AI output is correct; see [evaluation-protocol.md](evaluation-protocol.md).

## Repeating the manuscript benchmark

Run `bun run bench --runs 20 --permutations 50` after installing the locked dependencies.
The timer covers replay and canonical serialization of the loaded inputs. Verification, loading and
hashing are timed separately or excluded. After five warm-ups, `replay_samples_ms` lists all
20 unrounded observations in run order. Sort the values and linearly interpolate at zero-based
index `(n - 1) * p` (type 7) before rounding to two decimals. The median averages observations
10 and 11. The 95th percentile uses 95% of observation 19 and 5% of observation 20.
The same estimator applies to per-item medians. Check the manifest problem count is zero
and both determinism flags are true.

The archived timing summaries below used the earlier order statistic at zero-based index
`floor(n * p)`. They are historical records. The new calculation leaves replay data and hashes unchanged.

## Environments

| Name | Machine | Software |
|---|---|---|
| **Dev container** | Cloud Linux container (kernel 6.18), Intel Xeon @ 2.80 GHz, 2 vCPU, 7.8 GB RAM | Bun 1.4.2, Node 22.22.0, PostgreSQL 16 binaries |
| **Clean install** | Same machine; fresh shallow clone from GitHub into an empty temporary directory, `env -i`, empty `HOME`, empty Bun cache, no `.env`, no credentials | as above |
| **GitHub Actions** | `ubuntu-24.04` hosted runner, a machine that never held the development checkout | Bun 1.4.2 (`oven-sh/setup-bun`), PostgreSQL 16 from the runner image |

Container registries (Docker Hub, GHCR, Quay, ECR, MCR) were not reachable from the dev container, so no container-image test was run. The GitHub Actions runner serves as the independent environment.

## 1. Clean installation

**Command:** `bun run verify:clean-install` (`scripts/dev/verify-clean-install.sh`), at commit `27c6795`. Raw result: `evaluation-data/clean-install-2026-10-20.json`.

| Step | Command | Result | Wall time (s) |
|---|---|---|---:|
| Clone | `git clone --depth 1 --branch phase2/scientific-validation` | pass | 1.1 |
| Install | `bun install --frozen-lockfile` (empty cache, 589 packages) | pass | 15.7 |
| Typecheck | `bun run typecheck` | pass, 0 errors | 39.7 |
| Lint | `bun run lint` | pass, 0 errors (41 warnings, all `react-refresh` / `exhaustive-deps`) | 13.2 |
| Tests | `bun run test` | 40 files, 434 tests, all passed | 59.9 |
| Replay | `bun run replay` | REPRODUCED (SHA-256 `9f439b9b…`) | 0.2 |
| Difference check | `bun scripts/repro/diff-results.ts --check` | pass, 0 unexplained | 0.0 |
| Use-case pages | regenerate + `git diff --exit-code docs/use-cases` | unchanged | 0.3 |
| Build | `bun run build` (no environment variables) | pass | 20.4 |
| Migrations | `bun run test:migrations` (throw-away PostgreSQL 16 cluster) | MIGRATION TEST PASSED | 2.5 |

Total: about 2.5 minutes. Two earlier runs of the same script failed in the migration step. Both failures were script defects, not product defects, and both are fixed:

- `runuser` was missing from the minimal `PATH`;
- the cluster directory was not reachable by the `postgres` user under a private `TMPDIR`.

**GitHub Actions.** Run 39413536261, commit `27c6795`; job `check` and job `reproducibility` both succeeded. The `reproducibility` job ran on `ubuntu-24.04`:

| Step | Duration from step timestamps (s) |
|---|---:|
| `bun install --frozen-lockfile` | 4 |
| Replay | < 1 |
| Difference check | 1 |
| Use-case check | < 1 |
| Determinism (20 runs, 50 permutations) | 5 |
| Migration test | 8 |
| Build | 15 |

The job log could not be downloaded from the dev container, so only step results and timestamps are reported for it.

## 2. Reproducibility and deterministic output consistency

**Command:** `bun run bench` (`scripts/dev/bench-replay.ts`) in the dev container. Raw result: `evaluation-data/bench-replay-2026-10-20.json`.

| Check | Result |
|---|---|
| Manifest verification (every input's SHA-256 and size) | 0 problems |
| 50 repeated replays in one process | 1 distinct output hash, equal to the expected `9f439b9b…` |
| 100 replays with items, baseline rows, knowledge bases, components and edges shuffled by a seeded generator (mulberry32, seed 20261020) | 1 distinct output hash, equal to the expected one |
| Same replay under Node 22.22.0 (Vitest, `src/test/replay.test.ts`) | byte-identical to the expected file |
| Fresh clone, empty cache (section 1) and GitHub Actions runner | identical output (the replay step compares byte for byte) |
| Dataset 1.0.0 result | kept unchanged; all 11 differences to the current result explained (`repro/expected/v1-to-v2-differences.json`) |
| Agreement with production | for all 12 items, replayed technique statuses, quote checks, CVE statuses and component checks equal what production stored at extraction time (`src/test/replay.test.ts`) |

**Scope.** These checks show that the deterministic stages are a pure function of the frozen inputs. They do not make the AI stages reproducible; the model outputs are frozen, not regenerated (docs/reproducibility.md, *Remaining sources of nondeterminism*).

## 3. Execution performance

Dev container, Bun 1.4.2, 12 items, 1,319 baseline rows, 1,271 knowledge-base techniques. Timed with `performance.now()` after 5 warm-up runs.

| Operation | n | Median (ms) | p95 (ms) | Min–max (ms) |
|---|---:|---:|---:|---:|
| Full replay of 12 items (validation, propagation, novelty, gaps, canonical JSON) | 50 | 110.8 | 150.4 | 85.9–172.6 |
| Manifest verification (hash all inputs) | 1 | 6.5 | – | – |
| Dataset load | 1 | 19.1 | – | – |

Validation time per item (median of 20 runs):

| Item | Stored text (characters) | Median (ms) |
|---|---:|---:|
| 01 CISA ICS advisory (lwIP/MQTT) | 4,053 | 5.08 |
| 03 CISA ICS advisory (eseecloud) | 9,340 | 23.19 |
| 04 CISA ICS advisory (Ignition) | 4,610 | 4.44 |
| 05 NVD CVE record | 998 | 1.56 |
| 09 NGA navigational warning | 226 | 0.14 |
| 02, 06–08, 10–12 (≤ 899 characters each) | 701–899 | 0.34–0.94 |

Validation time grows faster than linearly with text length. Each quote is located by normalising the full text again, so the cost is about the number of quotes × the text length. At these sizes it stays well below the time of one LLM call, but very long documents would benefit from normalising the text once.

The whole command, including Bun start-up, took 0.2–0.3 s in the clean-install runs.

Build and check durations for the dev container are in section 1. In separate runs on the development checkout, the times were similar: typecheck 38.6 s, test suite 55.1 s, build 19.1 s.

## 4. Automated tests and coverage

**Suite.** 40 test files with 434 tests (Vitest 4.1.11, jsdom), all passing. Phase 2 added:

| File | Tests | What it covers |
|---|---:|---|
| `src/test/scientific-validation.test.ts` | 21 | Rules A–D and gap status. Positive cases: exact and parent-qualified names, hash-verified EMB3D names, sufficient quotes, NVD-confirmed CVEs, curated and same-name equivalences. Negative cases: partial or extended names the old suffix rule accepted, empty names, names that cannot be verified, unchecked CVEs, model-proposed equivalents. Boundary cases: the word minimum and the character minimum applied separately, CVE-identifier quotes. Regressions: missing flags never count as verified; trivial quotes stay out of gaps; a candidate cannot be confirmed when validation failed |
| `src/test/provenance.test.ts` | 12 | Rendered-prompt SHA-256 (stable, changes with report, components or knowledge base; template hash does not), no prompt text stored, legacy/template/rendered tags, triage template tag, unchanged tool schema, knowledge-base fingerprints identical with names or name hashes, research baseline without analyst additions, append-only version planning, detection of a database without the new columns |
| `src/test/useCases.test.ts` | 3 | Use-case pages equal the committed files; required wording ("not a confirmed threat") |
| `src/test/replay.test.ts` (extended) | 12 | 1.0.0 result preserved and differences recomputed; EMB3D hash verification |

Existing fixtures were updated to set validation flags explicitly, because missing flags no longer count as passing (strict gating). The database migration has its own test (`bun run test:migrations`, section 1). It checks the backfill, idempotency, the immutability trigger, the append-only history, baseline origins and row-level security.

**Coverage.** Command: `bun run test:coverage`, V8 provider, scope `src/lib/**`. Raw result: `evaluation-data/coverage-2026-10-20.json`.

| Scope | Statements | Branches | Functions | Lines |
|---|---:|---:|---:|---:|
| All of `src/lib` | 46.31% (2,387/5,154) | 40.32% (1,681/4,169) | 46.47% (627/1,349) | 49.17% (1,637/3,329) |
| Deterministic core (14 modules) | 93.94% (992/1,056) | 75.84% (653/861) | 95.96% (285/297) | 97.20% (624/642) |

The deterministic core is the code that validation, novelty, gap classification and the replay consist of: `analysis`, `gapSummary`, `kbParse`, `provenance`, `extractionHistory`, `extractionPrompt`, `replay`, `replayFiles`, `replayDiff`, `sha256`, `baselineDerive`, `evaluation`, `useCaseReport` and `architecture-parse`.

Per module:

| Module | Statements | Branches |
|---|---:|---:|
| `analysis.ts` (validation rules) | 95.88% | 86.58% |
| `gapSummary.ts` | 94.02% | 87.87% |
| `provenance.ts` | 100% | 90.90% |
| `extractionHistory.ts` | 100% | 87.50% |
| `replay.ts` | 97.33% | 79.36% |
| `sha256.ts` | 100% | 100% |
| `replayDiff.ts` | 80.51% | 39.18% |

**Low coverage, stated plainly.** The server modules that need Supabase, the network or an LLM are mostly not covered by unit tests:

| Module | Statements |
|---|---:|
| `extract.server.ts` | 5.55% |
| `kb.server.ts` | 4.10% |
| `feed.server.ts` | 21.49% |
| `cve.server.ts` | 23.80% |
| `threatModel.ts` | 8.45% |

Their pure parts were moved into tested modules (prompt construction, version planning, NVD interpretation, knowledge-base parsing). The database side is exercised only by the migration test, and neither these modules nor the user interface has an end-to-end test against a live database.

## 5. Summary

| Property | Result |
|---|---|
| Reproducibility | Byte-identical replay in three environments (dev container, clean install, GitHub Actions); earlier reference result kept, with every difference explained |
| Determinism | 1 output hash across 50 repeated runs and 100 seeded input permutations; same under Bun and Node |
| Installation | Clean install from a fresh clone with empty caches and no secrets: every step passed (about 2.5 min) |
| Tests | 434 tests in 40 files, all passing; deterministic core about 94% statement coverage; `src/lib` overall 46% |
| Performance | Full 12-item replay median 111 ms; per-item validation 0.1–23 ms |
| Not evaluated | AI accuracy; usefulness to analysts; behaviour against a live production database (the migration is not applied to production) |

## 6. Re-run after the release cleanup (dataset 1.2.0)

**Commit.** `fed34c0` on the private release branch: EMB3D names withheld, new screenshots.

**Measured** on 2026-10-21 in the dev container. The container now reported an **Intel Xeon @ 2.10 GHz** (2 vCPU, 7.8 GB), a different host from the 2.80 GHz runs above, so timings are not comparable with sections 1 and 3.

Raw files:

- `evaluation-data/clean-install-2026-10-21.json`;
- `evaluation-data/bench-replay-2026-10-21.json`;
- `evaluation-data/coverage-2026-10-21.json`;
- `evaluation-data/redaction-verification-2026-10-21.json`.

| Measurement | Result |
|---|---|
| Clean installation (fresh clone, empty caches, `env -i`, no `.env`) | All 10 steps passed; tests **41 files / 442 tests** (8 new tests for the withholding and the name scan) |
| Step times (s) | install 3.6, typecheck 20.0, lint 6.0, tests 32.7, replay 0.1, build 10.2, migrations 1.5 |
| Replay of dataset 1.2.0 | Byte-identical to `repro/expected/replay-output-v3.json` (SHA-256 `bc59986d…`) |
| Determinism | 50 runs → 1 hash; 100 seeded permutations → 1 hash; both equal to the expected result |
| Replay time, 12 items (n = 50) | median 52.2 ms, p95 72.6 ms (on the 2.10 GHz host) |
| Differences to dataset 1.1.1 | Only `inputs.baseline_fingerprint.sha256` and `inputs.research_baseline_sha256`. All statuses, the 16 qualified findings, the 7 candidate gaps and every count are identical (`repro/expected/v2-to-v3-differences.json`; private check against the unredacted 1.1.1 archive: `redaction-verification-2026-10-21.json`) |
| Coverage, `src/lib` | statements 46.97% (2,450/5,216), branches 41.16% |
| Coverage, deterministic core (same 14 modules as before) | statements 94.10% (1,020/1,084), branches 76.72%, functions 96.01%, lines 97.28% |
| New modules | `redaction.ts` 100% statements / 87.5% branches; `emb3dNameScan.ts` 100% / 100% |
| EMB3D name check | No EMB3D name in any tracked file, outside the four allow-listed identifiers (`scripts/release/check-emb3d-names.ts`) |

**Local deployment.** For the screenshots, the application ran from this code against a local stack (`scripts/dev/demo-stack/`):

- PostgreSQL 16 with all migrations;
- Supabase Auth v2.169.0;
- PostgREST v12.2.3.

Sign-in and the home, news, news-item and model-gap pages worked against it. This is a local smoke test, not an end-to-end test of a hosted deployment. Not exercised: scheduled ingestion (pg_cron and pg_net are stubs), live LLM analysis, e-mail and MFA enrolment.

## Re-running

```sh
bun run verify:clean-install          # section 1
bun run bench                         # sections 2 and 3
bun run test:coverage                 # section 4 (writes coverage/ and prints the summary)
```

## 7. Re-run on the merged release candidate (2026-11-06)

**Commit.** `9817bc5` on the private branch `release/softwarex`: the release candidate of section 6 merged with the application changes made on `main` since then (incident map, incidents, weekly page, maritime + cyber pre-filter, new sources, `extract-v5`/`triage-v5`). Same dev container type as section 6 (Intel Xeon @ 2.10 GHz, 2 vCPU, 7.8 GB), Bun 1.4.4.

Raw files:

- `evaluation-data/clean-install-2026-11-06.json`;
- `evaluation-data/bench-replay-2026-11-06.json`;
- `evaluation-data/coverage-2026-11-06.json`.

| Measurement | Result |
|---|---|
| Clean installation (fresh clone, empty caches, `env -i`, no `.env`) | All 10 steps passed; tests **58 files / 557 tests** |
| Step times (s) | install 3.2, typecheck 24.4, lint 7.1, tests 52.1, replay 0.1, build 12.4, migrations 1.9 |
| Replay of dataset 1.2.0 | Byte-identical to `repro/expected/replay-output-v3.json` (SHA-256 `bc59986d…`); the frozen items keep their stored `extract-v4` outputs, so the newer prompts do not change the result |
| Determinism | 50 runs → 1 hash; 100 seeded permutations → 1 hash; both equal to the expected result |
| Replay time, 12 items (n = 50) | median 51.47 ms, p95 80.12 ms |
| Coverage, `src/lib` | statements 50.35% (2,947/5,852), branches 45.19% |
| Coverage, deterministic core (same 14 modules) | statements 94.1% (1,020/1,084), branches 76.66%, functions 96.01%, lines 97.28% |
| Migrations | All 10 migrations applied to a throw-away PostgreSQL 16 cluster (`bun run test:migrations`) and to the local demo stack |
| EMB3D name check | Passed (`scripts/release/check-emb3d-names.ts`) |
| Public tree | Built locally with `--verify` (466 files, no problems; gitleaks not installed in this container, a pattern scan for keys and tokens found nothing). Not pushed |
