# Maribly 1.1.1

| Resource | Version or identifier |
| --- | --- |
| [Maribly source](https://github.com/erbasmuhammed/maribly/tree/v1.1.1) | 1.1.1 · [`3e9b9a4`](https://github.com/erbasmuhammed/maribly/commit/3e9b9a438872c84f70cd9352e42b3e802c75057f) |
| Development build for the application fixes | `f17e0c1a005d1614633891cc4700d9420f69ff83` |
| [Software used for the archived measurements](https://github.com/erbasmuhammed/maribly/tree/f48564b60f91342d605a80fca601ea66cba144ed) | 1.1.0 |
| Development build used for the measurements | `94ab7157cc982a88108681bd70aa4335f6e175f4` |
| [Reproducibility dataset](https://doi.org/10.5281/zenodo.25544108) | 1.3.0 · 10.5281/zenodo.25544108 |
| [Reference architecture and original risk data](https://doi.org/10.5281/zenodo.23159723) | PASTA package 1.0.3 |
| [Software licence](LICENSE.txt) | AGPL-3.0-or-later |
| [Data credits and third-party terms](NOTICE.md) | Terms vary by component |

This patch updates the scheduler, report storage, incident filters, dashboard, replay controls and loading indicators. See the [changelog](CHANGELOG.md) for details. The frozen inputs, offline comparison code, expected outputs and database schema are identical to those in 1.1.0. The archive retains its original source reference and timings. This repository has an independent history. Its commit IDs identify the distribution, which includes the original application source, tests, demo, migrations, frozen inputs and replay code. Distribution-specific changes cover documentation, citation files, licensing notices and automated checks. The workflow runs offline checks without querying the hosted workspace. Internal release reports, account configuration and development history are excluded.

## Reproduce the comparison

From the repository root, install dependencies once with Bun 1.4.2 and Node.js 22.12 or later. No hosted account, database or model key is needed for the comparison.

```sh
bun install --frozen-lockfile
bun run repro:check
bun run test
bun scripts/dev/bench-replay.ts --runs 20 --permutations 50
```

The [reference output](repro/expected/replay-output-v3.json) covers 12 reports and 16 qualified assignments. The [four matching modes](docs/reproducibility.md#cross-catalog-matching) yield 9, 8, 8 and 7 distinct findings, respectively. Timing depends on the machine. The figures in the manuscript refer to Maribly 1.1.0, build `94ab715`. The [archived observations](docs/evaluation-data/bench-replay-94ab715.json) give a median of 88.63 ms and a 95th percentile of 121.88 ms.

For a separate offline check, extract `Maribly-Replay-1.2.0.zip` from the linked dataset. Run `python3 verify.py` in the extracted directory with Node.js 24 available. The archive contains the comparison code and minimal type declarations for that task. The [installation guide](README.md#installation) covers the demo and full application.

## Live monitoring

Dataset 1.3.0 adds `Maribly-Live-Monitoring-2026-12-22.zip` alongside the unchanged offline replay archive. It covers 22 November to 21 December 2026 (UTC). See the [reproducibility guide](docs/reproducibility.md) for the observation time and database requirements. The archive includes the counting rules.

Cite the software and the dataset separately. The dataset DOI identifies the examples, measurements and monitoring results.
