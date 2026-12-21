# Data model

Schema: `db/migrations/20261008000000_keelwatch_schema.sql` (all tables in `public`, RLS on every table).
Reads require membership (`is_member`); writes require owner/editor (`can_edit`). Roles live in `user_roles`.

| Table | Content |
|---|---|
| `components` | Ship components (id e.g. `1.3.4`, name, short_name, layer, category, `component_class`, upstream/downstream, keywords, `tech_profile`, baseline risk summary) |
| `arch_edges` | Directed dependencies between components |
| `baseline_threats` | Baseline threat model rows: component_id, threat_id, framework, consequence, max_residual_risk, records |
| `kb_techniques`, `kb_sync`, `kb_crosswalk` | MITRE KB techniques, versions, revoked-by/deprecated crosswalk |
| `technique_equivalence` | Enterprise ↔ ICS equivalences (`curated` and automatic `same name`) |
| `feed_sources`, `feed_items`, `feed_runs` | Sources, ingested items (status, relevance, model, prompt tag, `app_version`, `date_flag`), run log |
| `reports` | Report text used for extraction (manual reports mirror into a disabled "Manual reports" source) |
| `extractions` | Raw model output, deterministic `validated` result, `propagation`, model, `app_version` |
| `expert_reviews` | Analyst accept/reject decisions per technique / direct component |
| `report_analyst_notes` | Private analyst notes — never sent to AI or exported |
| `eval_labels`, `eval_snapshots` | Gold-set labels (analyst-only) and frozen evaluation snapshots |
| `feed_briefs`, `boards`, `board_items`, `ai_feeds` | Briefs and reader organisation |
| `cve_cache` | NVD / KEV lookups |
| `app_meta` | Settings (feed caps, import metadata, `ingest_url`) |
| `cron_tokens` | Scheduler bearer token (service role only) |
| `user_roles`, `user_invites` | Roles and invitations |

Architecture JSON (`data/architecture.json`) uses `schema_version` 1.0: `layers`, `components`, `edges`.
