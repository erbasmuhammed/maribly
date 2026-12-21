# Contributing

1. Fork, create a branch, and follow the quick start in the README.
2. Before opening a pull request run `bun run lint`, `bun run typecheck` and `bun run test`.
3. Keep deterministic logic (validation, gap counting, comparison, filters) in pure modules with unit tests.
4. Schema changes: add a new SQL file to `db/migrations/` (timestamped); include grants and RLS policies.
5. All LLM calls must go through `src/lib/llm.server.ts`; pin exact model ids and bump the prompt version when prompts change.
6. Never commit API keys, fetched non-open articles, database dumps or synthetic data presented as real.
7. Report security issues privately to the maintainers rather than in public issues.
8. By contributing you agree that your contribution is licensed under AGPL-3.0-or-later, the project licence.
