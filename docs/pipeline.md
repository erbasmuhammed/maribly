# Pipeline

1. **Schedule** — pg_cron calls `POST /api/public/hooks/feed-ingest` hourly with a bearer token from
   `cron_tokens`. Scheduled runs closer than 30 minutes to the previous scheduled run are refused and logged.
   Full scans normally run every three hours. Between scans, the scheduler processes the oldest eligible
   reports within the daily cap and reserves capacity for later scans. Full runs alternate priority work
   with the oldest eligible reports. The run history identifies interrupted and partial runs separately.
   Hand-started runs are logged as MANUAL and excluded from live latency.
2. **Fetch** — Each due source is fetched (RSS/Atom, CISA KEV, NVD, GHSA, arXiv, OpenAlex, Semantic Scholar and
   Crossref paper queries, CSAF advisory directories (`csaf_dir`), ransomware.live claims filtered to
   maritime and logistics, MARAD, NGA MSI, MITRE). HTTP 403, or a timeout on two consecutive runs, is recorded as
   *blocked*; withdrawn feeds are *retired*; a Semantic Scholar rate limit leaves the source due for the next run.
   Copyrighted sources keep only title, link, date and RSS summary. `DEMO_MODE` limits to open-licence sources.
3. **Deduplicate** — canonical URL hash and title similarity; duplicates are linked as "also reported by".
4. **Date validation** — dates more than one day in the future are cleared and flagged (`date_flag`), in
   code (`src/lib/dates.ts`) and by database triggers.
5. **Maritime + cyber pre-filter** (`src/lib/topicFilter.ts`) — the only keyword gate, applied to news sources:
   general security news must name a maritime subject and a cyber subject in title/summary, maritime trade news a
   cyber subject, GNSS news both, government CERT advisories a maritime subject or a technology ships run on (ICS/OT,
   embedded, navigation, AI/autonomy, a component's technology profile; CISA ICS advisories always) (GNSS/AIS jamming and spoofing
   count as cyber; "attack" or "breach" alone do not). Technology sources (ICS/OT, AI/ML/autonomy, academic
   papers, vulnerability feeds, ICS advisories) go straight to triage; ransomware claims and threat-intelligence
   pulses are filtered for maritime victims and topics when fetched. Rejects are kept as `prefilter_rejected`
   with the reason, with a 5% audit sample to estimate filter recall. A one-off owner action (Settings → Sources,
   "Filter earlier news") applies the same rule to items collected before the filter existed.
6. **AI triage** (prompt `triage-v5`, given the ship's component list; relevance must name a listed part) — batches of 10, relevance 0-1 + criterion: *maritime* (cyber security
   concerning ships, ports, maritime navigation/communication), *shore* (incidents or claims involving maritime
   organisations on land), or *technology* (an attack, vulnerability or
   research on technology an autonomous ship runs on: AI/ML and its supply chain, perception and sensor fusion,
   robotics/autonomy software, ICS/embedded). Bounded by a persisted daily cap.
7. **AI extraction** — forced tool call returning techniques, CVEs, actors, malware, technologies and direct
   components, each with a verbatim evidence sentence.
8. **Deterministic validation** — technique ids/names against the KB, deprecation/crosswalk, CVE format + NVD,
   evidence verified against the source text, unknown components flagged.
9. **Propagation** — downstream components via `arch_edges` (context only).
10. **Baseline comparison** (render time) — `In baseline`, `Covered (equivalent)`, `New for this component`,
    `Not in baseline`; legacy ids resolved via the crosswalk.

All LLM calls go through `src/lib/llm.server.ts` (`LLM_PROVIDER`, `LLM_API_KEY`, `TRIAGE_MODEL`, `EXTRACTION_MODEL`).
Triage and extraction each walk a model chain: the primary model, its fallbacks (e.g. smaller Gemini models) and
any free-tier provider whose key is set (`groq:`, `mistral:`, `openrouter:`, `github:`, `cerebras:` specs). Quota,
overload, unknown model, rejected key or an unsupported request moves to the next model. Each item stores the model
spec actually used, prompt `version#hash` and `app_version` (`v<version>+<commit>`), so mixed-model runs remain
traceable; report the model mix when publishing results.
