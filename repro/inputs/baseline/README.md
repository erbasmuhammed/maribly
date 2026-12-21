# Baseline threat model: `baseline-pasta-v1.0.3.csv`

Maribly's comparison table, derived from the **PASTA baseline threat-model replication package v1.0.3**.

- **DOI:** [10.5281/zenodo.23159723](https://doi.org/10.5281/zenodo.23159723)
- **Authors:** M. Erbas, A. W. Amro, S. Shaikh, L. Tsiopoulos, R. Vaarandi, G. Erceylan, V. Gkioulos, G. Kavallieratos
- **Licence:** data CC BY 4.0, scripts MIT

This file is a derived table: rows are grouped and aggregated as described below. It is redistributed under **CC BY 4.0** with the attribution above. Framework identifiers remain subject to their owners' terms (MITRE ATT&CK, ATLAS, EMB3D).

## Derivation (scripts/repro/derive-baseline.ts, src/lib/baselineDerive.ts)

**Input.** `data/02_risk/retained_risk_instances.csv` from the package. Its SHA-256 is checked against the package's `MANIFEST.sha256` before deriving: `386594fee11b678120ac998542c79fef7738126ccd0c0664741d79088aad518a`.

**How the 1,453 and 1,319 figures arise.** These counts come from the package's own data and `EXPECTED_RESULTS.json`:

| Step | Count | Where the number comes from |
|---|---:|---|
| Raw risk rows | 1,513 | `EXPECTED_RESULTS.json` `raw_risk_rows` |
| minus excluded EUVD rows | −60 | `excluded_euvd_rows`, `data/02_risk/excluded_euvd_2024_1860_rows.csv` |
| **Retained risk instances** | **1,453** | rows of `retained_risk_instances.csv`, each with a distinct `record_id` |
| grouped by (component, threat/vulnerability identifier) | **1,319** | `supplementary.distinct_source_identifier_contexts` |

Within a component, 1,191 identifiers occur in exactly one risk instance, 122 in two and 6 in three (1,191 + 2·122 + 3·6 = 1,453). In every repeated case the instances have different consequences: for example, `AML.T0015` has three instances on each of components 2.1, 2.2, 3.1, 3.2, 3.3 and 3.4. Grouping by (component, identifier) and by (component, identifier, source type) gives the same 1,319 groups.

**Rows.** One row per (component, framework, identifier):

- `component_id`: Maribly id of the package component. Names are matched to `inputs/architecture.json`, and all 34 match.
- `framework`: package `source_type` `ATT&CK` → `ATT&CK ICS`. All 964 ATT&CK instances use ATT&CK for ICS identifiers (`T0xxx`); the script refuses any other ATT&CK id. `ATLAS` and `EMB3D` are kept as they are.
- `records`: number of retained risk instances in the group. These sum to 1,453.
- `max_residual_risk`: highest `residual_risk` in the group.
- `consequence`: distinct consequences in the group, sorted and joined with `"; "`. **Exception (dataset 1.2.0 on):** for every EMB3D row the package's consequence is the EMB3D threat name, which the EMB3D Terms of Use do not let us redistribute. In all 441 EMB3D rows the value is therefore replaced by `EMB3D threat name withheld` (`withholdEmb3dNames` in `src/lib/baselineDerive.ts`). No other column or row differs from the derivation. The replay does not use this column, so no label depends on it.

**Result.** 1,319 rows: 844 ATT&CK ICS, 441 EMB3D, 34 ATLAS. The `records` column sums to 1,453. See `derivation.json` for the run record:

- `output_sha256` is the committed file, `f4fa47b5…`;
- `unredacted_sha256` is the table before the EMB3D names were withheld, `b589d55d…`. That table was the file of datasets up to 1.1.1, kept in the private development archive only.

`bun scripts/repro/derive-baseline.ts --package <dir> --keep-emb3d-names` writes the unredacted table to the git-ignored `repro/local/` for comparison.

**Consistency check.** For each of the 34 components, the derived row count, record sum and maximum residual risk equal the `risk_summary` stored in `inputs/architecture.json` (`distinct_threats`, `risk_records`, `max_residual_risk`; the last is stored rounded to 3 decimals). The check runs in the derivation script and in `src/test/replay.test.ts`.

## Relation to the production database

Production's `baseline_threats` table reports 1,319 rows. It was loaded from an older import table, not from this file. Row-by-row equality with this derived file has **not** been verified, because no export of the production table was available. The consequence and residual-risk aggregation used by that older import is unknown. Maribly's novelty labels use only (component, framework, identifier), so those two columns do not affect replay results.

## Using your own baseline

Any CSV with the columns `component_id,threat_id,framework,consequence,max_residual_risk,records` works. Component ids must exist in the architecture; `framework` is one of `ATT&CK ICS`, `ATLAS`, `EMB3D`. Run:

```sh
bun scripts/replay.ts --baseline path/to/your-baseline.csv --out my-replay.json
```
