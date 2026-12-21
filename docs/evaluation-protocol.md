# Evaluation protocol

## What has been evaluated, and what has not

| Evaluated (results in [technical-evaluation.md](technical-evaluation.md)) | Not evaluated |
|---|---|
| Exact reproducibility of the deterministic stages from stored model output | Accuracy of AI triage, extraction or component mapping |
| Determinism under repeated runs and permuted inputs | Precision, recall or F1 of any stage |
| Clean installation outside the development environment | Whether candidate gaps are real, previously unknown threats |
| Automated tests (positive, negative, boundary, regression) and code coverage | Usefulness to analysts (no user study) |
| Execution time of the replay and of the build and test steps | Comparison with other tools or with a keyword baseline |

No human-subject study, expert annotation or gold-standard labelling was carried out for this release. The AI outputs in this repository and in the use cases are therefore **unvalidated model output**. Deterministic checks (scientific-validation.md) filter them for well-formedness and grounding, but they do not establish correctness. Any publication based on this release must not report accuracy, precision, recall, F1, improved detection or confirmed discovery of previously unknown threats.

## Built-in support for a future accuracy evaluation

The software contains an evaluation module (Research › Evaluation, `src/lib/evaluation.ts`). It allows a later study by independent analysts, but none has been run. If one is run, use this protocol:

1. **Freeze the configuration.**
   - Set `KB_PINNED=true` and `KB_AUTO_SYNC=false`.
   - Record the app version and commit, the models, and the prompt SHA-256 values (Settings › Pipeline).
   - Record the research-baseline fingerprint (Settings › Data).
2. **Sample** reports independently of the pipeline output. For example, take all items from a period and a source set, including items the filters rejected; use the triage and filtered-items audits for those.
3. **Label.** Independent analysts label each report in Research › Evaluation:
   - relevant yes/no;
   - the correct direct components;
   - the correct techniques.

   Labels come only from analysts; the app never generates labels. Report agreement between analysts. Analyst notes are not part of the evaluation and are never exported.
4. **Metrics.** Compute precision, recall and F1:
   - for triage, as a binary decision;
   - for component mapping and technique extraction, set-based and micro-averaged.

   Report each with n and confidence intervals. A simple comparison baseline is keyword-only matching of component names, acronyms and knowledge-base technique names.
5. **Snapshot.** Save an evaluation snapshot and export it as CSV. The snapshot (schema `maritime-cti-eval-snapshot/2`) freezes:
   - the outputs, including the extraction version;
   - the reviews;
   - the baseline and knowledge-base provenance.
6. **Latency.** Measure publication → integration for live, scheduled items only. Exclude backfill, manual and undated items.
7. **Report** n, the sampling frame, model ids, prompt hashes, the commit, the knowledge-base versions, the baseline fingerprint and known limitations.
