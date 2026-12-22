# Reproducibility

This guide covers Maribly **1.1.1** and the [version 1.3.0 dataset](https://doi.org/10.5281/zenodo.25544108). The offline comparison code is unchanged from Maribly 1.1.0, build `94ab715`, which produced the archived benchmark. See [release provenance](../RELEASE.md).

Zenodo published dataset 1.3.0 on 22 December 2026. Choose the archive for the analysis you want to check.

- **Offline comparison.** Extract `Maribly-Replay-1.2.0.zip` and run `python3 verify.py` in the extracted directory with Node.js 24 available. The archive is unchanged. The instructions below also cover replay from the source repository.
- **Live monitoring.** Open `Maribly-Live-Monitoring-2026-12-22.zip` for counts by processing status, shipboard component and architectural layer from 22 November to 21 December 2026 (UTC). The counts reflect the database on 22 December 2026 at 07:29:56 UTC. The archive includes the counting rules and two PostgreSQL queries. The queries require a Maribly database. Their results depend on the database contents.

Maribly has two kinds of stages:

- **AI stages.** Relevance triage and CTI extraction call a large language model. Their outputs cannot be regenerated bit for bit (see [nondeterminism](#remaining-sources-of-nondeterminism)).
- **Deterministic stages.** Everything after the model can be reproduced exactly from the stored model output:
  - knowledge-base validation;
  - CVE status;
  - quote verification;
  - component checks;
  - dependency propagation;
  - baseline novelty labels;
  - gap aggregation.

The reproducibility package in [`repro/`](../repro) freezes stored model outputs together with every other input. The offline replay recomputes the deterministic stages with the same functions the web app uses.

The offline replay dataset remains at **1.2.0**. It withholds EMB3D threat names (see [EMB3D names](#emb3d-names-dataset-120)) and otherwise retains the data from version 1.1.1. Its reference result is `repro/expected/replay-output-v3.json`, produced with the Phase 2 validation rules ([scientific-validation.md](scientific-validation.md)).

Earlier reference results are kept unchanged, and every difference is explained (see [Versions of the reference result](#versions-of-the-reference-result)):

- 1.0.0;
- 1.1.0 / 1.1.1.

## Run the replay

Requirements: Bun (tested with 1.4.2; older versions are untested). The replay was produced with Bun 1.4.2 and checked with Node 22.22 under Vitest (both give the same output hash). No AI key, Supabase project or network is needed.

```sh
bun install
bun run replay
```

**What `bun run replay` does**

- checks every input against `repro/MANIFEST.json` (SHA-256 and size);
- replays the 12 frozen items;
- prints a summary;
- compares the canonical JSON output byte for byte with the current expected result named in the manifest (`repro/expected/replay-output-v3.json`).

**Exit codes**

- `0`: identical; the run prints `REPRODUCED: output is identical to the expected result.`
- `1`: the output differs; the first differing line is shown.
- `2`: an input is missing or changed.

**Other commands**

| Command | Purpose |
|---|---|
| `bun scripts/replay.ts --out result.json` | Write the replay output as well |
| `bun scripts/replay.ts --baseline my.csv --out result.json` | Replay against your own baseline (columns `component_id,threat_id,framework,consequence,max_residual_risk,records`) |
| `bun scripts/repro/build-kb.ts --emb3d-names`, then `bun scripts/replay.ts --emb3d-full repro/local/emb3d-v2.0.1-full.json` | Rebuild EMB3D with names locally (not committed) and confirm identical statuses, labels and gaps |
| `bun run repro:check` | Replay, then check that every difference to the 1.0.0 result is explained (`scripts/repro/diff-results.ts --check`) |
| `bun run repro:use-cases` | Regenerate the two use-case pages in `docs/use-cases/` (a test checks they are current) |
| `bun run bench` | Replay timing, repeated runs and 100 seeded permutations of the inputs ([technical-evaluation.md](technical-evaluation.md)) |
| `bun run test:migrations` | Apply all database migrations to a throw-away local PostgreSQL 16 cluster and check the provenance migration |
| `bun run verify:clean-install` | Fresh clone, empty caches, minimal environment; runs every step above and writes timings to JSON |
| `bun run test` | Includes `src/test/replay.test.ts`, `src/test/useCases.test.ts`, `src/test/scientific-validation.test.ts`, `src/test/provenance.test.ts` and `src/lib/kbParse.test.ts` |

**What the automated tests check** (`src/test/replay.test.ts`)

- Every manifest hash matches.
- The replay output equals the expected file, both by SHA-256 and byte for byte.
- Repeated runs, and runs with items, baseline rows or knowledge bases in reverse order, produce identical output.
- The replay makes no network call.
- All four novelty labels occur, along with the documented control cases:
  - an empty extraction;
  - a technique name the knowledge base rejects (`NAME_MISMATCH`);
  - a routine GPS navigational warning;
  - the lwIP/MQTT advisory, where Enterprise `T1190` is covered through `T0866` and EMB3D `TID-327` is not in the baseline, both on component 2.6.
- Downstream components never become findings.
- For every item, the replayed technique statuses, quote checks, CVE statuses and component checks equal what production stored at extraction time.
- The pinned knowledge-base versions are recorded, and the EMB3D knowledge-base file holds no names; EMB3D names are nevertheless verified, through their hashes.
- The 1.0.0 reference result is unchanged (SHA-256 checked), and the committed list of differences to the current result is recomputed and has no unexplained entry.
- Every item comes from an openly licensed source and carries its licence and content hash.
- The baseline has 1,319 rows whose records sum to 1,453, and it matches the architecture's per-component risk summaries for all 34 components.

## What is frozen (versions and hashes)

`repro/MANIFEST.json` is authoritative; it lists the SHA-256 of every input. The key values are below.

| Input | Version / identity | Upstream source and SHA-256 |
|---|---|---|
| Software | Base commit `af9e59b6da0dd69ef7d7ac78e9efc10ed3f801fd` (audited version); branch `phase1/reproducible-package` | — |
| Architecture | 34 components, 41 edges, `schema_version` 1.0 (`repro/inputs/architecture.json`) | Identical to PASTA replication package v1.0.3 `components.csv` (layer, category, description, classes for all 34) and `system_graph_relations.csv` (all 41 edges); 212 mitigations in both. File SHA-256 `e89d2020…f867f40` |
| Baseline | 1,319 rows / 1,453 records (`repro/inputs/baseline/baseline-pasta-v1.0.3.csv`); EMB3D consequence withheld | Derived from package v1.0.3 `retained_risk_instances.csv` (SHA-256 `386594fe…aad518a`, verified against the package manifest). Output SHA-256 `f4fa47b5…f94a08a`; before withholding (datasets ≤ 1.1.1, private archive only) `b589d55d…d71127` |
| ATT&CK Enterprise | v20.0, 867 techniques (161 deprecated or revoked) | `mitre-attack/attack-stix-data` tag v20.0, commit `20664a88…`, `enterprise-attack-20.0.json`, SHA-256 `81113ba9…ce534352` |
| ATT&CK ICS | v20.0, 115 techniques (11 deprecated or revoked) | same commit, `ics-attack-20.0.json`, SHA-256 `c9ca0ce5…c1e1183` |
| ATLAS | 2026.09, 208 techniques | `mitre-atlas/atlas-data` tag v2026.09, commit `3259f388…`, `dist/v6/ATLAS-2026.09.yaml`, SHA-256 `935efa93…ddb66688` |
| EMB3D | 2.0.1, 81 threats (**identifiers and name hashes only**) | `mitre/emb3d` commit `0d7c25bb…`, `assets/emb3d-stix-2.0.1.json`, SHA-256 `3fed4b36…cebc1d8` |
| Equivalences | 1 curated pair (`repro/inputs/equivalences-curated.json`) plus 37 same-name pairs derived from the pinned KB | — |
| Items | 12 items; stored text and LLM output from the production export of 2026-10-20T08:46:58Z; EMB3D names in the model output replaced by their SHA-256 (items 01, 03, 05) | Export file SHA-256 `e32f3e1b…f51b153` (the export itself is not redistributed). Each item records its report id, extraction id and content SHA-256, and `provenance.redaction` where a name was withheld. |
| Expected output (offline replay 1.2.0) | `repro/expected/replay-output-v3.json`, schema `maribly-replay-output/2` | SHA-256 `bc59986d5cb562c1fe9bc8f108cfc2cd538ebfac373f6197a2b5f13461d31bd9` |
| Expected output (datasets 1.1.0 / 1.1.1, kept) | `repro/expected/replay-output-v2.json`, manifest `repro/history/v1.1.1/MANIFEST.json`, produced by commit `f0782bc` | SHA-256 `9f439b9bec12c2b675d3754db7c755d88ae160ea1824cd15ceb25576b3906140` |
| Expected output (dataset 1.0.0, kept) | `repro/expected/replay-output.json`, manifest `repro/history/v1.0.0/MANIFEST.json`, produced by commit `de2cf57` | SHA-256 `0fece98b6c208d207b3a8f49af5e4753fd447ed67da0f021e8be57e6d0ac141d` |

The pinned knowledge-base counts (867 / 115 / 208 / 81) equal the counts the production knowledge base reported after its sync of 2026-10-16. The knowledge-base parsers used by `scripts/repro/build-kb.ts` are the same functions the live sync now calls (`src/lib/kbParse.ts`).

**Models that produced the frozen outputs.** These are recorded per item and show why model outputs are not reproducible:

| Model | Items |
|---|---:|
| `gemini-3.5-flash-lite` | 6 |
| `gemini-3.8-flash` | 2 |
| `gemini-3.6-flash` | 2 |
| `gemini-3.5-flash` | 1 |
| `mistral:ministral-14b-2512` | 1 |

All ran with reasoning effort "low" where applicable. Ten of the twelve came from fallbacks after the primary model was unavailable. They were produced by 8 different builds.

## How each input was built

| Input | Command | Needs |
|---|---|---|
| Knowledge bases | `bun scripts/repro/build-kb.ts` | `raw.githubusercontent.com`. Each file is fetched at a fixed commit and refused if its SHA-256 differs. |
| Baseline | `bun scripts/repro/derive-baseline.ts --package <unzipped replication package v1.0.3>` | The package (DOI 10.5281/zenodo.23159723) |
| Items | `bun scripts/repro/freeze-items.ts --export <Settings › Export › JSON file>` | The owner's dataset export. Only CISA, NVD, NGA MSI and arXiv items are accepted; the item list is in `repro/selection.json`. |
| Manifest / expected | `bun scripts/replay.ts --write-expected && bun scripts/repro/manifest.ts` | — |

## The 1,319 baseline rows and the 1,453 risk records

This was checked against the original data: replication package v1.0.3, all 64 files verified against its own `MANIFEST.sha256`.

1. The package records **1,513** raw risk rows. **60** EUVD rows are excluded (listed in `excluded_euvd_2024_1860_rows.csv`), leaving **1,453 retained risk instances**: the rows of `retained_risk_instances.csv`, each with a distinct `record_id`.
2. A component can hold several risk instances for the same threat or vulnerability identifier, each with a different consequence. Within a component, 1,191 identifiers occur once, 122 twice and 6 three times (1,191 + 244 + 18 = 1,453).
3. Grouping by (component, identifier) gives **1,319** groups. The package reports the same number as `distinct_source_identifier_contexts`. Adding the source type to the grouping key changes nothing.
4. Maribly stores one baseline row per group (`records` = instances in the group). The 1,319 rows' `records` therefore sum to 1,453.
5. `data/architecture.json` holds the same quantities per component: the sum of `risk_summary.distinct_threats` is 1,319, and the sum of `risk_summary.risk_records` (= `baseline_risk_record_count`) is 1,453. The derived table matches all 34 components exactly; maximum residual risk matches within the file's 3-decimal rounding.

In short: **1,453 = risk instances; 1,319 = distinct component × identifier pairs.** Re-running `derive-baseline.ts` on the package reproduces the committed file byte for byte. Checked on 2026-10-21:

- SHA-256 `f4fa47b5…f94a08a`, with the EMB3D names withheld;
- `b589d55d…d71127` with `--keep-emb3d-names`, equal to the file of datasets ≤ 1.1.1;
- the package's own `MANIFEST.sha256` verified for all 64 files.

The architecture's `source` field cited package v1.0.1 until dataset 1.1.1; it now cites v1.0.3 with its DOI. Components, edges and layers are unchanged and equal the package's 34 components, 41 relations and 212 mitigations. Exact derivation rules and the framework mapping are in [`repro/inputs/baseline/README.md`](../repro/inputs/baseline/README.md).

**Open point:**

- Production's `baseline_threats` table reports 1,319 rows but was loaded from an earlier import table. It was not compared row by row with the derived file, because there is no export of that table. The consequence and residual-risk aggregation of that older import is unknown. Novelty labels use only component, framework and identifier.

## Provenance and redistribution

| Material | Licence / terms | Status in the repository |
|---|---|---|
| Architecture and baseline | CC BY 4.0 (replication package `LICENSE.md`; package scripts MIT), DOI 10.5281/zenodo.23159723. The first author confirmed on 2026-10-20 that the package will be published on Zenodo and that redistribution is agreed. | Included with attribution. **The Zenodo record must be public before the paper cites it**; the package `CITATION.cff` still says "Unpublished draft". |
| ATT&CK Enterprise and ICS | MITRE ATT&CK Terms of Use: copies allowed for research, development and commercial purposes with the copyright designation and licence reproduced | IDs, names, tactics and deprecation only; `repro/inputs/kb/LICENSE-ATTACK.txt` and the notice in each file |
| ATLAS | Apache License 2.0 | IDs, names, tactics; `repro/inputs/kb/LICENSE-ATLAS.txt` |
| EMB3D | EMB3D Terms of Use: copies for internal business or commercial use with notice to MITRE (EMB3D@mitre.org); other uses need MITRE's permission | **No EMB3D names anywhere in dataset 1.2.0**; identifiers and SHA-256 hashes of the normalised names only (see [EMB3D names](#emb3d-names-dataset-120)). Names can be rebuilt locally with `build-kb.ts --emb3d-names`. |
| CISA advisories, CISA KEV, NGA MSI | U.S. Government works, not subject to copyright in the United States (17 U.S.C. § 105). CISA advisories are TLP:CLEAR. Joint advisories co-sealed with partner agencies (`AA…`) are **refused** by `freeze-items.ts`, because the partners' rights are not established; dataset 1.0.0 item 02 (AA25-343A) was replaced for this reason. | Full stored text, with publisher and licence recorded per item |
| NVD | NVD data is a U.S. Government work; the CVE records it contains are used under the CVE Terms of Use (CVE® is a registered trademark of The MITRE Corporation) | Full stored text, with the terms recorded per item |
| arXiv | Metadata, including abstracts, is CC0 1.0 under the arXiv API Terms of Use; full papers keep their authors' licence | Abstract only, as stored by Maribly (truncated at 700 characters); no full text |
| Stored LLM output and Maribly metadata | Part of Maribly (AGPL-3.0-or-later) | Included unchanged, except the EMB3D names replaced by their hashes |

## EMB3D names (dataset 1.2.0)

The EMB3D Terms of Use do not permit redistributing EMB3D threat names. Dataset 1.2.0 therefore contains none.

| Where | Datasets ≤ 1.1.1 | Dataset 1.2.0 |
|---|---|---|
| Knowledge-base file `inputs/kb/emb3d-v2.0.1-ids.json` | Identifier + `name_sha256` | Unchanged |
| Baseline `consequence` of the 441 EMB3D rows | The EMB3D threat name (34 distinct names), inherited from the replication package | `EMB3D threat name withheld` (`withholdEmb3dNames`, `scripts/repro/derive-baseline.ts`) |
| Model output, `name` of the EMB3D techniques in items 01, 03, 05 | The name the model gave | Empty; `name_sha256` holds the SHA-256 of the normalised name (`src/lib/redaction.ts`). `provenance.redaction` records the field and the SHA-256 of the output before withholding |
| Use case 1, test fixtures | Name shown or used | "withheld" with the hash prefix; tests use invented names |

**What still works and what changes**

- **Validation.** It compares a withheld model name through its hash with the knowledge base's name hash (`validateTtp`), so every status is exactly what the plain name gave. Mismatches are still rejected.
- **Results.** The replay output of 1.2.0 equals that of 1.1.1 except for the baseline fingerprint. The fingerprint covers the `consequence` column: `inputs.baseline_fingerprint.sha256` and `inputs.research_baseline_sha256` change.
- **Unchanged.** Technique statuses, the 16 qualified findings, the 7 candidate gaps and every count are unchanged. See `repro/expected/v2-to-v3-differences.json`, checked by `src/test/replay.test.ts`.
- **Private check against 1.1.1.** `scripts/repro/verify-redaction.ts` compares 1.2.0 with the unredacted 1.1.1 dataset from the private development archive. It confirmed that:
  - only the 441 consequence values and 3 model-supplied names differ;
  - every replayed result is identical.

  Report: `docs/evaluation-data/redaction-verification-2026-10-21.json`.
- **Reproducing the baseline.** Anyone holding the replication package can reproduce the committed baseline byte for byte with `derive-baseline.ts`. `--keep-emb3d-names` writes the unredacted table to the git-ignored `repro/local/` instead, for comparison.
- **Name check.** `scripts/release/check-emb3d-names.ts` and a test search every tracked text file for all 81 EMB3D names through their hashes, so no name is stored in the check either.
  - Four identifiers are allow-listed (`release/emb3d-allowlist.json`), because their names are identical to ATT&CK technique names (TID-311, TID-328) or are generic CWE terms (TID-320, TID-323).
  - They are allowed only outside EMB3D-attributed fields.

**Limitations of withholding**

- The model output in 1.2.0 is no longer byte-identical to what the model returned: the EMB3D names are hashed.
- The unredacted outputs are kept in the private development archive. Each item's `provenance.redaction.raw_sha256_before` identifies them.
- With locally rebuilt EMB3D names (`build-kb.ts --emb3d-names`, then `replay.ts --emb3d-full`), statuses, labels and gaps are unchanged; only `official_name` differs.

## Versions of the reference result

A methodological correction must not silently replace an earlier reference result. The package therefore keeps both:

| Dataset | Expected result | Rules | Reproduce |
|---|---|---|---|
| 1.0.0 | `repro/expected/replay-output.json` (SHA-256 `0fece98b…`) | Phase 1 (suffix name match, any-substring quotes, model-proposed equivalents count) | In the development repository: `git checkout de2cf57 && bun install && bun run replay`. Commit `de2cf57` contains the replaced item 02 and is not part of a clean public release; there, the 1.0.0 result can be checked by its SHA-256 and through the explained differences, but not re-run. |
| 1.1.0 / 1.1.1 | `repro/expected/replay-output-v2.json` (SHA-256 `9f439b9b…`; identical for both, since 1.1.1 changes only architecture metadata) | Phase 2 (rules A–D in scientific-validation.md) | Development repository only (`git checkout f0782bc && bun run replay`): these datasets contain EMB3D names and are not redistributed |
| 1.2.0 | `repro/expected/replay-output-v3.json` (SHA-256 `bc59986d…`) | Phase 2; EMB3D names withheld | `bun run replay` |

`repro/expected/v1-to-v2-differences.json` lists every difference with its cause (`src/lib/replayDiff.ts`).

- All 11 differences are caused by the replaced item 02.
- None is unexplained.
- On the 11 shared items the corrected rules change no status, quote verdict or finding.

`repro/expected/v2-to-v3-differences.json` lists the two differences between 1.1.x and 1.2.0. Both are the baseline fingerprint, caused by the withheld consequence text; none is unexplained.

`bun scripts/repro/diff-results.ts --check` and the tests recompute both files.

## Provenance of live analyses

These records are kept in production from Phase 2 on. They are not needed for the replay, but they make later live results traceable.

**Prompt provenance**

- The extraction and triage prompts are built by pure functions (`src/lib/extractionPrompt.ts`, `triagePrompt` in `feed.server.ts`). The wording is byte-identical to the earlier prompts.
- Each extraction stores, in `extractions.provenance`:
  - the SHA-256 of the exact rendered request (system message, user message and tool schema, canonical JSON);
  - the SHA-256 of the template;
  - the knowledge-base fingerprint;
  - the model.
- The prompt tag is `extract-v5#sha256:<16 hex>` for the rendered prompt and `extract-v5#tpl:<16 hex>` for the template shown in Settings (`triage-v5#tpl:<16 hex>` for triage). Triage stores `triage_prompt_sha256` per item. The packaged items store the extraction, model label, application build and timestamps. The offline replay reads those outputs directly. See the per-item build list below.
- Tags in the older form `#<12 hex>` are hashes of transpiled function source, not of the prompt. `promptTagScheme` labels them `legacy-code-hash`.

**Knowledge-base versioning**

- `KB_PINNED=true` makes the live sync fetch the same pinned releases as the package (`src/lib/kbPins.ts`):
  - ATT&CK v20.0 at commit `20664a88…`;
  - ATLAS v2026.09 at commit `3259f388…`;
  - EMB3D 2.0.1 at commit `0d7c25bb…`.
- Each download is hashed and refused on mismatch.
- `KB_AUTO_SYNC=false` stops scheduled runs from changing the knowledge base.
- Every sync records the content SHA-256 in `kb_sync` and appends a row to `kb_sync_history`.
- Each extraction records the knowledge-base versions it was validated against (`kb_versions`).

**Extraction history**

- Re-analysis or revalidation no longer overwrites or deletes earlier extractions. It inserts a new version (`version`, `superseded_at`) and leaves the earlier one intact.
- A database trigger forbids changing stored model output or validation flags.
- Analyst reviews of mappings that still exist are carried forward, with `carried_from_review_id`.
- `revalidateExtraction` (owner-only server function `revalidateStored`) re-runs the deterministic checks on the stored model output with no AI call.

**Baseline versioning**

- Every import of the baseline threat model creates a `baseline_versions` row with the file's SHA-256 and row count. Imported rows carry `origin = 'imported'` and the version id.
- Rows added by an analyst ("Add to threat model") carry `origin = 'analyst_added'` and the report they came from.
- The *research baseline* (imported rows only) and the *working baseline* (with analyst additions) each have a fingerprint. Both are shown in Settings › Data and written into evaluation snapshots (schema `/2`).

**Migration and test**

- All of this is added by `db/migrations/20261020000000_scientific_provenance.sql`. It is additive and idempotent, and it backfills existing rows.
- `bun run test:migrations` applies every migration to a throw-away local PostgreSQL 16 cluster. It checks:
  - the backfill;
  - idempotency;
  - the immutability trigger;
  - the append-only history;
  - baseline origins;
  - row-level security.
- The migration has **not** been applied to production.
- The application code falls back gracefully on a database without the new columns.

## Cross-catalog matching

Run these commands from the repository root after installing the locked dependencies.
Each command uses the same 12 reports, extractions, component assignments, catalogs and original model.
Every mode resolves superseded identifiers. The flags change only the Enterprise-to-ICS comparison.
The default run checks the standard reference. The other modes write separate experimental outputs.

```sh
bun scripts/replay.ts --out original.json
bun scripts/replay.ts --matching identifiers --out identifiers.json
bun scripts/replay.ts --matching names --out names.json
bun scripts/replay.ts --matching curated --out curated.json
```

| Mode | Same-name pairs | Curated pairs | Already expected | Expected (similar) | New for this part | New threat | Distinct findings |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| identifiers | 0 | 0 | 3 | 0 | 3 | 10 | 9 |
| names | 37 | 0 | 3 | 1 | 4 | 8 | 8 |
| curated | 0 | 1 | 3 | 1 | 3 | 9 | 8 |
| full | 37 | 1 | 3 | 2 | 4 | 7 | 7 |

- The project records T1190 and T0866 as **related** in `repro/inputs/equivalences-curated.json`. Both describe exploiting a network service. The curated rule treats the existing T0866 entry on 2.6 as a reason to inspect that entry before opening a separate finding. An analyst still checks the actual service and how it is reached. The name match to T0819 alone leaves T1190 uncovered on 2.6.
- T1210 shares its normalized name with T0866 on 1.1.3. Name matching accounts for that change.
- T1068 on 2.7 shares its normalized name with T0890 elsewhere. The label changes from *New threat* to *New for this part* and it stays on the review list.

See `src/test/replayMatching.test.ts` for the individual checks. The single-entry model revision is a separate experiment using full matching.

## Per-item extraction builds

Dataset 1.2.0 uses the following v1.0.0 application builds, as recorded in `extraction.app_version` in `repro/inputs/items/`.
The build identifies the extraction environment. The current live prompt version applies to newly processed reports.

| Item numbers | Build |
| --- | --- |
| 01, 09 | 905a8ec |
| 02, 12 | 588a9ff |
| 03 | 35562ae |
| 04 | ad8d739 |
| 05, 06 | 6e9a869 |
| 07, 08 | f2f2cfa |
| 10 | 5663ca0 |
| 11 | 10d4141 |

## Illustrative use cases

[Use case 1](use-cases/use-case-1-ics-advisory-lwip-mqtt.md) (a CISA ICS advisory) and [use case 2](use-cases/use-case-2-maritime-gps-spoofing.md) (a maritime GPS-spoofing paper) follow one frozen item each through extraction, deterministic validation, architecture mapping and candidate-gap classification. The pages are generated from the replay (`bun run repro:use-cases`), and a test checks that they are current. They illustrate the software; they are not evidence of accuracy.

## Remaining sources of nondeterminism

**Replayed (deterministic given the frozen inputs)**

- KB validation, quote verification, CVE status, component checks, propagation, novelty labels and gap aggregation.
- Order independence is tested.
- Sorting uses an explicit `en` collation.
- Residual risk: quote matching uses `String.prototype.normalize("NFKC")`, whose Unicode tables come from the JavaScript engine's ICU version. Exotic characters could normalise differently on very different runtimes. The frozen items do not depend on this (production and replay agree for every item).

**Not replayed (nondeterministic or time-dependent in the live system)**

| # | Source | Where | Effect | Mitigation in this package |
|---|---|---|---|---|
| 1 | LLM sampling: no `temperature` or seed is sent | `llm.server.ts` `toolCompletion` | Same input can give different output | Stored outputs are frozen; the LLM is not re-run |
| 2 | Model fallback across providers | `triageModels`, `extractionModels` | Outputs come from different model families (5 models across the 12 items) | Model recorded per item |
| 3 | Provider-side model updates behind undated model names | provider | A model name may not identify a fixed snapshot | Recorded as observed; cannot be pinned by Maribly |
| 4 | Prompt includes the runtime component list and full KB candidate lists | `extract.server.ts` | Prompt changes when the KB or architecture changes | KB and architecture frozen here; the live prompt is not |
| 5 | ~~Prompt tag is a hash of transpiled function source~~ | `extractionPrompt.ts`, `feed.server.ts` | Fixed in Phase 2: SHA-256 of the rendered prompt and of the template are stored; older tags are labelled `legacy-code-hash` | Items in the frozen dataset predate the fix |
| 6 | Production KB auto-sync from unpinned branches (default configuration) | `kb.server.ts`, scheduled `kb` source | Validation depends on the sync date | KB pinned by commit and hash here. From Phase 2, `KB_PINNED=true` / `KB_AUTO_SYNC=false` pin it live, and extractions record `kb_versions`; production settings are unchanged until the owner enables them |
| 7 | CVE checks call NVD at extraction time (UNCHECKED on failure) | `cve.server.ts` | Status depends on NVD availability and date | Statuses frozen from production per item |
| 8 | Live sources, time windows, publisher blocking | `feed.server.ts` fetchers | Collected items differ by date | Not reproduced; items frozen |
| 9 | Deduplication depends on arrival order and an unordered 2,000-item pool | `runIngestion` | Which copy is kept can vary | Not reproduced |
| 10 | Pre-filter audit sample uses `Math.random()` | `prefilterQueue` | Different 5% sample per run | Not reproduced |
| 11 | Extraction order by relevance under a daily cap and time budget | `runIngestion` | Which items get analysed depends on backlog and timing | Not reproduced; items chosen explicitly |
| 12 | ~~Re-analysis overwrites the stored extraction~~ | `extractReport` | Fixed in Phase 2 once the migration is applied: append-only versions; earlier rows before that were lost | Frozen copies are kept here |
| 13 | Baseline can be changed in the app ("Add to threat model"); novelty is computed at render time | `threatModel.ts`, `gapSummary.ts` | Live gap numbers can drift | Baseline frozen (CSV + hash). From Phase 2, analyst additions are tagged and excluded from the research-baseline fingerprint |

## Limits of what this demonstrates

- It demonstrates that, given the stored model output, Maribly's deterministic analysis is exactly reproducible offline, with versioned, licensed inputs.
- It does **not** measure the accuracy of triage, extraction or component mapping, and makes no claim of validated threat discovery.
- The novelty labels are candidate gaps relative to the frozen baseline, pending expert review.
- An accuracy evaluation requires independent reference labels ([evaluation-protocol.md](evaluation-protocol.md)). None exist, and none are reported.
