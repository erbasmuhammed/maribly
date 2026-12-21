# Scientific validation rules

This page explains how Maribly decides whether an AI-proposed mapping can count. It also gives the measured effect of the Phase 2 corrections.

**Scope of these rules.** They check that a model claim is *well-formed*, *grounded in the source text* and *consistent with the official knowledge bases*. They do **not** show that the claim is correct. No accuracy, precision, recall or F1 has been measured for Maribly's AI stages. Every result produced by these rules is a *candidate* until an analyst accepts it.

| Level | What it means | Who decides |
|---|---|---|
| AI output | A technique, component or CVE proposed by the model, with a quote the model says it copied | The language model; not independently validated |
| Deterministically validated | The output passes rules A–D below; reproducible exactly from the stored output | Code (`src/lib/analysis.ts`), offline-reproducible |
| Candidate gap | A validated direct finding absent from the baseline threat model | Code; a lead for an analyst, not a confirmed threat |
| Confirmed gap | An analyst accepted both the technique and the component | Analyst, in the review workflow |

## Rule A: technique identity and name

Implemented in `validateTtp`; tests are in `src/test/scientific-validation.test.ts`.

1. **Format.** The identifier must match its framework's pattern, otherwise `BAD_FORMAT`.
2. **Existence.** It must exist in the knowledge base, otherwise `NOT_FOUND`.
3. **Deprecation.** It must not be deprecated or revoked, otherwise `DEPRECATED`; the replacement is recorded.
4. **Name present.** An empty name gives `NAME_MISSING`. This is new: before Phase 2, an empty name passed.
5. **Name match.** Names are normalised by lower-casing and collapsing every non-alphanumeric run to one space. The name must then equal the official name **exactly**. For a sub-technique, the model may also give "parent name + sub-technique name" (`name_check: parent_qualified`). Anything else is `NAME_MISMATCH`.
   - Before Phase 2 a name passed if either normalised string *ended with* the other. A name such as "Phishing" therefore validated against any technique whose name ended in "phishing".
6. **Knowledge-base copy without names.** EMB3D names cannot be redistributed, so the public package stores only the SHA-256 of each normalised official name (`name_sha256`).
   - The model's normalised name is hashed and compared (`name_check: hash`).
   - If neither the name nor its hash is available, the status is `NAME_UNVERIFIED`, and the technique does not count.
   - Before Phase 2 an empty knowledge-base name matched any name, so EMB3D names passed unchecked in the replay.

Only `status = VALID` gives `id_valid = true`.

## Rule B: evidence (quotes)

Implemented in `evidenceCheck` and `cveEvidenceCheck`.

Every technique, component, CVE, actor, malware and technology claim carries a quote. Each quote gets one status:

| Status | Condition |
|---|---|
| `EMPTY` | No quote |
| `NOT_FOUND` | The quote does not occur in the stored text after normalisation (NFKC, typographic quotes, zero-width characters, whitespace, case) |
| `TOO_SHORT` | The quote occurs but has fewer than **5 words** or fewer than **20 characters** (`EVIDENCE_RULES`) |
| `VERIFIED` | The quote occurs and meets both minimums |

**Why the minimums.** A one- or two-word quote such as "GPS" or "the attackers" occurs in almost any relevant text, so it tells the analyst nothing. Before Phase 2, any substring passed.

**CVE exception.** A CVE quote that contains the CVE identifier and occurs in the text is `VERIFIED` even when it is short. The identifier is itself an exact, checkable reference. It supports only "the report concerns this CVE".

**Limit.** A verified quote shows that the text contains those words. It does not show that the words support the claimed technique or component; for example, the quote may describe a threat in general rather than an observed attack. That is an analyst decision (use case 2 shows one such case).

## Rule C: equivalence and baseline coverage

Implemented in `noveltyFindings` and `threatModel.ts`.

A finding is *covered by an equivalent* when the baseline lists another technique that Maribly treats as the same behaviour. Coverage is established **only** by:

- **curated** equivalences (`data/technique_equivalence_curated.json`, each with a source and notes; `repro/inputs/equivalences-curated.json` in the frozen dataset);
- **automatic same-name** pairs between ATT&CK Enterprise and ATT&CK ICS techniques with identical official names, derived from the pinned knowledge base.

The model may also propose an ICS equivalent (`ics_equivalent_id`). Before Phase 2 that proposal could mark a finding as covered. It now never establishes coverage:

- it is kept as `proposed_equivalent`, with `proposed_covered_by` when the baseline would contain it;
- it is shown as "ICS equivalent proposed by the AI" for the analyst;
- adding a technique to the threat model ("Add to threat model") also uses only established equivalents.

## Rule D: CVE validity

Implemented in `cveVerdict`; NVD responses are interpreted by `interpretNvdResponse`.

| NVD status | Verdict | Counts as security evidence |
|---|---|---|
| `VALID` (found in NVD) | `VALID` | yes |
| `BAD_FORMAT`, `NOT_FOUND` | `INVALID` | no |
| `UNCHECKED` (NVD unreachable, rate-limited or not queried) | `UNCHECKED` | **no** |

Before Phase 2, an unchecked CVE could mark a component as threatened. Now a CVE marks a component only when NVD confirmed it. The interpretation of NVD HTTP responses is a pure function with its own tests: HTTP 404 or zero results → `NOT_FOUND`; a record → `VALID`; any other non-2xx status (403, 429, 5xx) or a malformed body → `UNCHECKED`.

## Strict gating

A technique **qualifies** (`techniqueQualifies`) only if all three hold:

- `status = VALID`;
- `id_valid = true`;
- `evidence_verified = true`.

A component **qualifies** (`componentQualifies`) only if:

- it exists in the architecture (`component_known = true`);
- its quote is `VERIFIED`.

Before Phase 2, a missing flag counted as passing. The rule is now that only an explicit `true` passes. Only qualified techniques on qualified direct components with model confidence ≥ 0.6 become findings. Components reached only through dependency propagation are context and never become findings.

## Gap status

Implemented in `gapStatus`.

| Status | Condition |
|---|---|
| `not_counted` | Low confidence, context only, already modelled or covered by an established equivalent, or the technique does not qualify |
| `candidate` | Qualified, new for the component or not in the baseline, not reviewed |
| `confirmed` | An analyst accepted both the technique and the component |
| `dismissed` | An analyst rejected the mapping |

Reports and the replay output show these statuses explicitly, so a candidate is never presented as a confirmed threat.

## Measured effect of the corrections

### On the frozen dataset (12 items)

Dataset 1.0.0 and 1.1.0 differ in one item, replaced for redistribution rights (see `repro/selection.json`). `bun scripts/repro/diff-results.ts --check` classifies all 11 differences between the two reference results as caused by that replacement, with 0 unexplained (`repro/expected/v1-to-v2-differences.json`).

On the 11 shared items, the corrected rules change no technique status, quote verdict, CVE status, component check or finding. The three EMB3D techniques are now name-checked by hash instead of passing unchecked, with the same result.

The 1.0.0 result is kept unchanged at `repro/expected/replay-output.json`.

Dataset 1.2.0 withholds EMB3D threat names. A withheld model-supplied name is compared through its hash, so rules A–D give exactly the same result. `repro/expected/v2-to-v3-differences.json` lists only the two baseline-fingerprint fields as differences (docs/reproducibility.md › EMB3D names).

### On the full production export

Measured with `bun scripts/repro/correction-impact.ts` on the owner's export of 2026-10-20: 511 analysed reports, no synthetic reports. The export is not redistributed; only aggregate counts are reported.

- "Stored" = the flags production stored at extraction time.
- "Revalidated" = the same stored model output checked with the current rules and the pinned knowledge base.

| Quantity | Stored | Revalidated |
|---|---:|---:|
| Techniques proposed | 300 | 300 |
| Technique status `VALID` | 282 | 282 |
| Technique status `NAME_MISMATCH` | 18 | 18 |
| EMB3D techniques name-checked by hash | (not checked) | 18 |
| Technique quotes verified | 294 | 291 |
| Technique quotes `TOO_SHORT` | (no rule) | 3 |
| Component quotes `TOO_SHORT` (of 301) | (no rule) | 0 |
| CVEs proposed | 29 | 29 |
| CVE verdicts (VALID / INVALID / UNCHECKED) | – | 19 / 10 / 0 |
| Candidate gaps against the derived baseline (distinct component × technique) | 43 | 41 |
| of which new for a component | 14 | 12 |
| of which not in the baseline | 29 | 29 |
| Findings where only the model's proposed equivalent would give coverage | 2 | 2 |

Notes on these numbers:

- **No per-technique status changed.** The 18 name mismatches were already rejected by production's suffix rule.
- **Quotes.** Three technique quotes are now too short to count. This removes two "new for a component" candidate gaps.
- **Proposed equivalents.** Two findings would have been treated as covered only because of the model's proposal. Under rule C they stay candidates, marked with the proposal for the analyst.
- **What the counts mean.** They describe how strictly the rules filter. They are not accuracy figures, and a smaller number of candidate gaps is not evidence of better detection.

## Reproducing these checks

```sh
bun run test                                     # rules A–D: positive, negative, boundary and regression tests
bun run repro:check                              # replay + every 1.0.0 → 1.1.0 difference explained
bun scripts/repro/correction-impact.ts --export <your dataset export JSON>
```

Stored extractions can be re-checked with the current rules without an AI call, through the owner-only server function `revalidateStored` (`src/lib/extract.functions.ts`, which calls `revalidateExtraction`). There is no button for it in the interface yet. This writes a new extraction version and keeps the earlier one (docs/reproducibility.md, *Extraction history*).
