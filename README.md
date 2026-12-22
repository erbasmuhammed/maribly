# Maribly — Maritime CTI mapper

**Software 1.1.1** · [Dataset 1.3.0](https://doi.org/10.5281/zenodo.25544108) · [Installation](#installation) · [User guide](docs/user-guide.md) · [Reproduce the results](docs/reproducibility.md)

This edition accompanies *Maribly: Mapping maritime cyber threat intelligence to component-based threat models of autonomous ships*. This release incorporates the application fixes from development build `f17e0c1`. The paper reports timings measured on Maribly 1.1.0, build `94ab715`. The offline comparison code and reference results are unchanged. The [release notes](RELEASE.md) identify the exact source, the dataset and the tests.

Maribly is a news reader for maritime and autonomous-ship cyber threat intelligence. Open any item to see
what happened, which parts of a 34-component reference ship it relates to (highlighted in 3D), why, which
techniques and CVEs it describes, and where it came from. Behind the reader, Maribly maps public
cyber-threat intelligence (CTI) onto the ship's components and compares it with an existing **baseline
threat model** (the threats the model already expects; these rows are not findings). It ingests advisories and news, triages them
with an LLM, extracts techniques (MITRE ATT&CK Enterprise/ICS, ATLAS, EMB3D), CVEs and affected
components with verbatim evidence, validates everything deterministically against the official
knowledge bases and shows **new attack paths**: techniques reported in the news against a component that the
baseline does not yet contain. An incident map, a weekly ship briefing and fixed training scenarios help readers
who are not threat modellers. The interface is available in English, Turkish and Estonian.

![Overview of the reference vessel with the week's component activity](docs/screenshots/dashboard.jpg)

*Captured on 19 December 2026 in Maribly 1.1.0 at build `dd28f10`. The figures show the deployed interface. Dashboard totals change as reports arrive. [Image sources and capture details](docs/screenshots/README.md).*

| News filtered to research papers | Model comparison |
|---|---|
| ![News reader with ship-component filters](docs/screenshots/feed.jpg) | ![CISA evidence for the infrared camera finding](docs/screenshots/new-attack-paths.jpg) |

## From a news item to the ship

- **Read with evidence.** Browse maritime news, advisories, vendor security notices, vulnerabilities, arXiv preprints and peer-reviewed research. Each analysed item shows its source, collected-text depth, summary, component mappings, techniques and CVEs. Security evidence is distinguished from a component merely being mentioned.
- **Scan the list quickly.** News cards carry tags derived only from the stored analysis: content type, attack type (for example GNSS jamming, AIS spoofing, ransomware or phishing, chosen by the same fixed rules as the scenarios), *Known exploited* for CISA KEV entries, the first CVE, *New to model* when the threat model does not yet cover a technique for that part, a named actor or malware, and the ship parts with security evidence.
- **Follow the reported attack path.** View the validated techniques in MITRE phase order and replay them on the ship. Quotes support the reported steps; dashed dependency context shows parts that could be reached next.
- **Explore a hypothetical outcome.** Eligible items offer a separate training scenario with a family selector when several attacks match, a 3D replay, clickable timeline, play/pause, restart, a time slider, readouts, assumptions and countermeasures.
- **Compare with the threat model.** Review new attack paths, priorities and technique coverage. The imported baseline describes expected threats; only qualified direct findings contribute to gaps.
- **See what happened at sea.** *Incidents* groups reports of observed events affecting vessels or maritime organisations on shore (*Shore & company*). Ship incidents require a vessel or shipboard system in the source text. The filters exclude general guidance and fleet studies unless the headline also indicates a specific impact. *This week at sea* ranks the week's items by fixed rules (look now, keep an eye on), at most two per ship system. The *incident map* places items in the sea area or port their text names, on a map with optional AIS traffic and a separate layer of 20 well-documented past incidents (2017–2025) with their public sources.

### A news item

![CISA lwIP advisory with the internal data pipeline highlighted on the vessel](docs/screenshots/news-item.jpg)

## Incident map

![Named sea areas shown as circles and historical incidents as diamonds on the Natural Earth map](docs/screenshots/incident-map.jpg)

An item is placed only when its text names a sea area, a coast or a port; positions are those places, not measured
positions. Product, webinar and event news is left out. Owners can enable recent vessel positions.
The world layer samples [Open Waters AIS](https://openwaters.io/api/ais/) reports up to five minutes old.
Fintraffic covers the northern Baltic with a 15-minute window. Both work without an AIS key.
The past-incident layer
is a fixed, hand-curated list (`src/lib/pastIncidents.ts`); each entry links its public source.

## The 34-component 3D reference ship

![The lwIP replay at depth one shows dependencies from 2.6 to 2.1 and 3.1](docs/screenshots/ship.jpg)

The model represents a generalized autonomous vessel with three linked layers:

| Layer | Components | Examples |
|---|---:|---|
| Physical systems and interfaces | 22 | GNSS/GPS, AIS, radar, communications, propulsion, steering and sensors |
| Decision-making and autonomy | 8 | Decision engine, ML module, feedback control, human override, data pipeline, target model and training data |
| Decision inputs and decision support | 4 | Data integration, autonomous navigation, situational awareness and collision avoidance |

Select a component to inspect its related news, risk, dependencies, expected threats and baseline controls.
Switch between the 3D ship and layered graph; show or dock layers, inspect labels, colour by recent news
or baseline risk, and replay an item's attack path. The sea environment includes waves, wakes,
background vessel traffic, buoys and a coastal backdrop, and day and night follow the viewer's local clock
(sky, sea, coast lights and lighting blend through dawn and dusk). Layers 2 and 3 are flat decks above the
ship by default; *Holographic decks* shows them as translucent copies of the hull instead.

The [reference architecture](data/architecture.json) supplies the component IDs and dependency graph.
This is an explanatory reference model, not a live digital twin of a particular vessel. A highlighted
part means the news relates to that part; it does not mean a vessel has been compromised.

## Hypothetical attack scenarios

![AIS training replay at 03:06 showing the real vessel and a displaced report](docs/screenshots/scenario-ais.png)

The catalogue now contains **39 fixed scenario templates**, available together in **Scenario library** (`/scenarios`), covering:

| Area | Scenario families |
|---|---|
| Position and traffic | GNSS spoofing; GNSS jamming; AIS spoofing/replay; AIS disruption; radar deception |
| Sensors and links | Sensor denial/blinding; sensor-data spoofing; communication denial; communication interception |
| Vessel control | Remote command takeover; propulsion tampering; steering tampering; chart/route tampering |
| AI and operational data | Adversarial ML evasion; training-data/model poisoning; model backdoor; prompt injection/agent abuse; navigation/operational data tampering |
| AI / ATLAS expansion | Model theft/extraction; training-data inference; AI service exhaustion/cost harvesting; retrieval poisoning; agent memory/context poisoning; agent tool/permission abuse; autonomous replication |
| Layer 3 decision support | Sensor-fusion manipulation; route-planner manipulation; situational-awareness/alarm manipulation; collision-avoidance logic manipulation; timestamp/synchronization replay |
| Authority boundaries | Forged/unauthorized maritime messages; loss of control authority |
| Systems and access | Ransomware/destructive malware; credential/access compromise; data exfiltration; supply-chain/update compromise; embedded-device/firmware tampering; shipboard service denial; mapped ship-system compromise |

Selection uses fixed rules over the stored text and validated mappings. GNSS, AIS and radar families
can match explicit text; other families also require an appropriate mapped ship component. Component-focused
fallbacks cover security-evidence parts when no more specific family matches. A reader sees only the
families supported for that item, rather than an arbitrary list of every template.

Each family has its own timeline and visual treatment: false positions or targets, lost sensor inputs
or communication links, altered controls, unavailable services, manipulated models or disclosed data.
The replay runs locally without an AI call. Optional **owner-only AI narration** connects the selected
template to the article; it does not generate the motion model or change the fixed scenario timing.

**These are labelled “Hypothetical, not in the article.”** Distances, times and percentages are illustrative.
The worst-case branch assumes the attack succeeds and independent checks or fallback controls do not
intervene. Scenarios are excluded from findings, statistics, new attack paths, evaluation, snapshots and exports.
They explain a possible consequence; they are not incident reconstruction or a prediction of ship behaviour.

See the [scenario guide](docs/scenarios.md) for the replay workflow, selection rules and implementation references.

## Pipeline

```text
 Sources (RSS / APIs)          Deterministic                LLM (one provider module)     Deterministic
 ───────────────────   ──►  fetch + dedupe (URL/title) ──►  triage (relevance 0-1)   ──►  KB validation (IDs, names,
 CISA, NVD, NCSC, …         date validation                 extraction (tool call:       deprecations, crosswalk)
                            maritime + cyber                 TTPs, CVEs, components,     evidence verification
                            pre-filter (5% audit)            verbatim evidence)          propagation (context only)
                                                                                         baseline comparison
                                                                                         ──► gaps, priorities, coverage
```

Only **direct** component findings with confidence ≥ 0.6 count as gaps (deduplicated per
report × component × technique); downstream propagation is context. See [docs/pipeline.md](docs/pipeline.md).

<details>
<summary>Current pipeline settings and model provenance</summary>

![Settings navigation with the Pipeline tab selected](docs/screenshots/pipeline.jpg)

</details>

## Installation

### Explore the manuscript examples locally

Use Bun 1.4.2 and Node.js 22.12+ from the repository root.

```sh
bun install --frozen-lockfile
bun run demo
```

Open http://127.0.0.1:8080/ and select a report to inspect the quoted evidence, techniques and component scores. Select a component to open the interactive ship, then explore the hypothetical scenarios and historical incident map. WebGL 2 enables 3D rendering. The first install downloads dependencies. After that, the static demo runs offline without an account, Docker, Supabase or API keys. External source links require a connection. Stop with Ctrl+C.

To skip the local server, run `bun run demo --portable` and open `demo/dist/Maribly.html` in a browser. This file includes the example data and assets. Keep it with the repository and its licensing notices.

The demo displays a projection of the 12 frozen inputs and the reference output. Run `bun run replay` to recompute the analysis. The demo has no live ingestion, live vessel traffic, private notes, editing, export controls or access to the operational workspace.

### Hosted peer review

The owner can create a 90-day link in **Settings → Users & account → Reviewer access**. It opens the live Maribly workspace in the standard invited reader view. Anyone with the link can browse current stories, full analyses, the ship, scenarios and historical incidents. Keep it within the confidential review process and revoke it before public distribution. A new link replaces the old link.

Each tab uses a temporary read-only grant. It cannot grant membership, sign in as the owner, edit data, export records or run analysis. Only the four projected reader operations accept the grant. They check the grant, the issuing owner's role and the existing shared view limits before displaying data. Revoke the link from the same panel to block new requests. Open views recheck every minute. Already viewed information cannot be recalled. Use **Exit review** to clear the tab's grant. No email, new account or database migration is needed.

There are two ways to run Maribly, with very different requirements:

| Goal | Needs | Verified |
|---|---|---|
| **Reproduce the deterministic analysis** (replay, tests, build) | Bun (tested with 1.4.2). No database, network or AI key | Yes: clean clone with empty caches, and GitHub Actions ([technical evaluation](docs/technical-evaluation.md)) |
| **Run the full web application** (live ingestion, AI analysis, review) | Bun, the Supabase CLI and Docker (or a hosted Supabase project), and an LLM API key | Migrations tested on a throw-away PostgreSQL 16 cluster. A full deployment from a clean checkout with Supabase services has **not** been tested end to end; the hosted instance is managed separately |

Reproduce only:

```sh
git clone https://github.com/erbasmuhammed/maribly.git maribly && cd maribly
bun install --frozen-lockfile
bun run replay        # prints REPRODUCED and exits 0
bun run test
```

## Quick start for the full application (Supabase CLI)

Requirements: [Bun](https://bun.sh) (tested with 1.4.2), [Supabase CLI](https://supabase.com/docs/guides/cli), Docker.

```sh
git clone https://github.com/erbasmuhammed/maribly.git maribly && cd maribly
bun install --frozen-lockfile
cp .env.example .env                 # fill in after the next step
./scripts/setup-supabase.sh          # starts local Supabase, applies db/migrations
# put the printed API URL, anon key and service_role key into .env, plus your LLM settings
bun run seed                         # architecture, equivalences, sources, MITRE KB sync
bun run seed -- --demo               # same, but only open-licence sources enabled
bun run dev                          # http://localhost:8080
```

Registration requires an invitation. Provision the first owner and configure scheduled ingestion as described in [Security rollout and initial setup](docs/security-rollout.md).

## Reproducing the deterministic analysis (no AI key needed)

For the cross-catalog sensitivity analysis, see [matching modes and expected counts](docs/reproducibility.md#cross-catalog-matching).

To reproduce the manuscript examples, use Bun 1.4.2 at the repository root. Run `bun install --frozen-lockfile` once with network access, then `bun run replay` offline. The replay needs no app account, Supabase instance or model key. The worked examples trace each result to the corresponding report and component.

| Example | What to inspect |
|---|---|
| [lwIP advisory](docs/use-cases/use-case-1-ics-advisory-lwip-mqtt.md) | Component 2.6 has an ICS equivalent for T1190. TID-327 remains open for review. |
| [GPS spoofing](docs/use-cases/use-case-2-maritime-gps-spoofing.md) | The stored extraction assigns T0832 to the GNSS/GPS receiver. The AIS interface is also mentioned. |

For a controlled comparison, keep the supplied files unchanged, copy the baseline CSV outside `repro/`, edit the copy, and run `bun scripts/replay.ts --baseline my.csv --out comparison.json`. This evaluates the modified baseline without replacing the archived output. See the [replay guide](docs/reproducibility.md) for the CSV schema.

The [Zenodo dataset](https://doi.org/10.5281/zenodo.25544108) includes two archives. Use `Maribly-Replay-1.2.0.zip` for the offline comparison and `Maribly-Live-Monitoring-2026-12-22.zip` for the 30-day monitoring results and counting rules. Running the two PostgreSQL queries in the monitoring archive requires a Maribly database.

`repro/` contains the frozen inputs for offline replay 1.2.0, including

- 12 openly licensed CTI items with their stored LLM output;
- ATT&CK v20.0 and ATLAS 2026.09, pinned by commit and hash;
- EMB3D 2.0.1 identifiers, with name hashes instead of names (no EMB3D names anywhere in the dataset);
- the 1,319-row baseline derived from the PASTA replication package v1.0.3 (CC BY 4.0, DOI 10.5281/zenodo.23159723).

`bun run replay` re-runs offline:

- knowledge-base validation;
- quote and component checks;
- propagation;
- novelty labels and gap aggregation.

It compares the result byte for byte with `repro/expected/replay-output-v3.json`. The earlier reference results (datasets 1.0.0 and 1.1.x) are kept, and every difference is explained.

```sh
bun install
bun run replay              # REPRODUCED: output is identical to the expected result.
bun run repro:check         # replay + every difference to the earlier reference results explained
bun run test                # unit, regression and reproducibility tests
bun run test:migrations     # database migrations on a throw-away local PostgreSQL 16 cluster
bun run verify:clean-install
```

This measures reproducibility, not AI accuracy. See:

- [reproducibility](docs/reproducibility.md);
- [validation rules](docs/scientific-validation.md);
- [technical evaluation](docs/technical-evaluation.md);
- the two [use cases](docs/use-cases/).

## Configuration

| Variable | Purpose |
|---|---|
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | Browser client (publishable) |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Server functions / seed |
| `LLM_PROVIDER` | `openai-compatible` (default; OpenAI, Gemini and other compatible endpoints) \| `anthropic` |
| `LLM_API_KEY`, `LLM_BASE_URL` | Provider credentials / endpoint |
| `TRIAGE_MODEL`, `EXTRACTION_MODEL` | Exact pinned model ids (no "latest") |
| `EXTRACTION_FALLBACK_MODELS` | Optional comma-separated models tried when the extraction model is overloaded (503), out of quota (429) or unavailable (404). Empty disables fallback. With the Gemini endpoint the default is `gemini-3.6-flash,gemini-3.5-flash,gemini-3.5-flash-lite`. The model actually used is stored on every item. |
| `TRIAGE_FALLBACK_MODELS` | Optional comma-separated triage chain after `TRIAGE_MODEL`. When unset, every free provider with a key below is appended automatically. |
| `GROQ_API_KEY`, `CEREBRAS_API_KEY`, `MISTRAL_API_KEY`, `GITHUB_MODELS_TOKEN`, `OPENROUTER_API_KEY`, `GEMINI_API_KEY` | Optional free-tier providers. Each key adds that provider (OpenAI-compatible endpoint, spec `name:model`) to the end of both chains; quota, overload, unknown model, rejected key or unsupported request moves to the next model. Override the default model with `<NAME>_MODEL` / `<NAME>_TRIAGE_MODEL`. The spec actually used is stored on every item. |
| `OPENALEX_API_KEY` | Optional free OpenAlex key for the peer-reviewed paper queries; raises the daily budget tenfold. Not needed for the default five daily queries. Without a prepaid balance OpenAlex refuses (429) rather than bills. |
| `SEMANTIC_SCHOLAR_API_KEY` | Optional free Semantic Scholar key (semanticscholar.org/product/api). Without it the paper queries share Semantic Scholar's anonymous rate limit; a refused (429) run is retried on the next hourly run instead of counting as failing. Crossref needs no key. |
| `RANSOMWARELIVE_API_KEY` | Optional free ransomware.live PRO key (my.ransomware.live). With it the ransomware-claims source uses the PRO API (no delay, no per-minute limit); without it, or if PRO fails, the free v2 API is used. |
| `OTX_API_KEY` | Optional free AlienVault OTX key (otx.alienvault.com). Without it the OTX source collects nothing and says so in its status. |
| `AISSTREAM_API_KEY` | Optional server-side backup for AISstream through 31 December 2026. Open Waters and Fintraffic work independently. |
| `DEMO_MODE` | `true` = ingest only public-domain / open-licence sources |
| `BASELINE_CSV` | Optional baseline threat model to load with the seed |
| `GIT_COMMIT` | Commit shown in Settings › Pipeline when built outside git |
| `KB_PINNED` | `true` = sync the pinned MITRE releases (hash-checked) instead of the latest upstream data; use for research runs |
| `KB_AUTO_SYNC` | `false` = scheduled runs never change the knowledge base |

Every analysed item stores the model, the prompt version with the SHA-256 of the rendered prompt (`extract-v5#sha256:…`), the knowledge-base versions and the app version + commit (`v1.1.1+<commit>`). Re-analysis adds a new extraction version and keeps the earlier ones.

## Data sources and licences

| Source | Licence / basis | Stored content |
|---|---|---|
| MITRE ATT&CK (Enterprise, ICS) | ATT&CK Terms of Use (royalty-free, attribution) | Technique id, name, tactics, short description |
| MITRE ATLAS | Apache 2.0 | same |
| MITRE EMB3D | EMB3D Terms of Use (copies for internal business or commercial use with notice to MITRE; other uses need MITRE's permission) | Synced at run time into the user's own database; the repository holds EMB3D identifiers and name hashes only, never names |
| CISA, NVD, MARAD, NGA MSI | US federal works (public domain) | Full text |
| UK NCSC | Open Government Licence v3.0 | Full text |
| CERT-EU | EU reuse policy (CC BY 4.0) | Full text |
| arXiv (API queries) | Metadata and abstracts, CC0 1.0 | Title, link, date, abstract |
| OpenAlex (peer-reviewed journal/conference queries) | Metadata CC0 1.0; abstracts remain the publishers' | Title, DOI link, authors, venue, date, abstract (not fetched in `DEMO_MODE`) |
| Semantic Scholar, Crossref (paper queries) | Semantic Scholar API licence; Crossref metadata open, abstracts remain the publishers' | Title, DOI link, authors, venue, date, abstract (not fetched in `DEMO_MODE`) |
| Vendor PSIRTs and CERTs (Siemens ProductCERT, CERT@VDE, Cisco, Fortinet, JVN, CSA Singapore, NCSC-NL) | Vendor and CERT security notices | Title, notice link, date, summary |
| ransomware.live (maritime and logistics claims) | Free API, non-commercial use | Victim, group, country, sector, date, short description and the ransomware.live page; always labelled an unverified claim, leak-site links and screenshots never stored |
| RansomLook (maritime claims) | CC BY 4.0 | Same fields and labelling as ransomware.live, attributed to RansomLook |
| AlienVault OTX (maritime pulses, optional key) | OTX terms | Pulse name, description excerpt, ATT&CK IDs, tags, reference links |
| [Open Waters AIS](https://openwaters.io/ais/faq/license/) | [Service terms](https://openwaters.io/terms/) and upstream credits | Owner-only world sample for non-commercial research |
| [Fintraffic](https://www.digitraffic.fi/en/marine-traffic/) | CC BY 4.0 | Northern Baltic positions |
| aisstream.io | Provider terms | Optional backup until January 2027 |
| Natural Earth (map coastline) | Public domain | Simplified land polygons in the repository |
| Other news / vendor blogs | Copyright of the publisher | Title, link, date, RSS summary only |

`DEMO_MODE=true` restricts ingestion to the open sources above. The repository contains **no fetched
articles and no database dump**; `data/` holds only the ship architecture, curated technique
equivalences and the source list.

## Limitations

- LLM triage/extraction can miss or mis-map items; all outputs carry evidence and need analyst review.
  The accuracy of the AI stages has **not** been evaluated (no gold standard, no expert annotation study);
  deterministic checks filter model output for well-formedness and grounding but do not establish correctness.
  New attack paths are *candidates* until an analyst confirms them. See [docs/evaluation-protocol.md](docs/evaluation-protocol.md).
- The app does not load a baseline threat model by default; without one every technique is "Not in baseline". The derived PASTA baseline (CC BY 4.0) is in `repro/inputs/baseline/` and can be imported in Settings › Data.
- Some publishers block automated requests (HTTP 403, or no answer on two consecutive runs); those sources are
  shown as *blocked by publisher* and their advisories must be added manually. Feeds a publisher has withdrawn are
  shown as *retired*. Bot protection is never bypassed.
  A publisher that answers with a maintenance page is shown as *publisher maintenance* and retried on every run.
- News sources pass a keyword filter before the AI triage: they must name a maritime and a cyber subject
  (`src/lib/topicFilter.ts`). An article that describes a maritime cyber incident in other words can be missed;
  the 5% audit sample of rejected items estimates how often.
- Publication dates are taken from feeds; dates in the future are rejected and flagged, never guessed.
- Coverage depends on the configured sources; it is not a complete picture of maritime threats.
- On free LLM tiers the pipeline may fall back across models and providers; each item records the model used,
  so results from mixed models should be reported as such.

## Interface languages

English, Turkish (Türkçe) and Estonian (Eesti), chosen in the account menu or on the sign-in page and remembered
per browser (the browser language is used the first time). Article text, AI output, MITRE names and stored values
stay in their original language.

## Access and privacy

The workspace is invitation-only (database trigger), with optional Google sign-in that never bypasses the
invitation. Every table uses row-level security; analyst notes are excluded from AI calls and exports.

## Documentation

[User guide](docs/user-guide.md) · [Scenario guide](docs/scenarios.md) · [Data model](docs/data-model.md) · [Pipeline](docs/pipeline.md) ·
[Evaluation protocol](docs/evaluation-protocol.md) · [Reproducibility](docs/reproducibility.md) · [Validation rules](docs/scientific-validation.md) ·
[Technical evaluation](docs/technical-evaluation.md) · [Use cases](docs/use-cases/) · [Notices](NOTICE.md) · [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) · [Citation](CITATION.cff)

## Development

`bun run lint` · `bun run typecheck` · `bun run test` · `bun run test:coverage` (lint, typecheck, tests, replay, migration test and build also run in GitHub Actions).
Stack: TanStack Start (React 19, Vite), Supabase (Postgres, Auth, RLS, pg_cron, pg_net), three.js.

For documentation-only changes that should not deploy, include `[skip vercel]` in the commit subject.
The optional Vercel configuration checks the commit subject for that marker.

## Citation

Use [CITATION.cff](CITATION.cff) for Maribly 1.1.1. If you reuse the examples or measurements, also cite the dataset.

Erbas, M., Tsiopoulos, L., & Vaarandi, R. (2026). *Maribly: Reproducibility dataset for mapping maritime cyber threat intelligence to ship components* (Version 1.3.0) [Dataset]. Zenodo. [10.5281/zenodo.25544108](https://doi.org/10.5281/zenodo.25544108).

## Licence

Copyright (C) 2026 Muhammed Erbaş and contributors.

Maribly is free software under the **GNU Affero General Public License v3.0 or later** (`AGPL-3.0-or-later`, full text in [LICENSE.txt](LICENSE.txt), identical to [LICENSE](LICENSE)).
You may use, study, modify and share it. If you distribute a modified version, or run one as a network service that
others use, you must make its complete source code available under the same licence and keep the copyright and licence notices.

Third-party reference data keeps its own terms (see *Data sources and licences* and [`NOTICE.md`](NOTICE.md)); the baseline threat model and reference
architecture derived from the PASTA replication package v1.0.3 are distributed under CC BY 4.0 with attribution (`repro/inputs/`). If you use Maribly in research, please cite it (see `CITATION.cff`).
