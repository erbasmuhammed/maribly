/**
 * Summarises coverage/coverage-summary.json (written by `bun run test:coverage`) for docs/technical-evaluation.md:
 * the whole of src/lib, the deterministic core (the modules the offline replay and the validation rules consist of)
 * and the server modules that need a database or network.
 *   bun run test:coverage && bun scripts/dev/coverage-summary.ts
 */
import { readFileSync } from "node:fs";

type M = { total: number; covered: number; pct: number };
type Entry = Record<"lines" | "statements" | "functions" | "branches", M>;
const d = JSON.parse(readFileSync("coverage/coverage-summary.json", "utf8")) as Record<string, Entry>;
export const CORE = ["analysis.ts", "gapSummary.ts", "kbParse.ts", "provenance.ts", "extractionHistory.ts", "extractionPrompt.ts", "replay.ts", "replayFiles.ts", "replayDiff.ts", "sha256.ts", "baselineDerive.ts", "evaluation.ts", "useCaseReport.ts", "architecture-parse.ts"];
const SERVER = ["extract.server.ts", "kb.server.ts", "feed.server.ts", "cve.server.ts", "threatModel.ts"];
const metrics = ["statements", "branches", "functions", "lines"] as const;
const byName = (n: string) => Object.entries(d).find(([k]) => k.endsWith(`/src/lib/${n}`))?.[1];
const pct = (c: number, t: number) => (t ? +((100 * c) / t).toFixed(2) : 100);
const aggregate = (names: string[]) => Object.fromEntries(metrics.map((m) => {
  const xs = names.map(byName).filter((e): e is Entry => !!e);
  const c = xs.reduce((s, e) => s + e[m].covered, 0), t = xs.reduce((s, e) => s + e[m].total, 0);
  return [m, { covered: c, total: t, pct: pct(c, t) }];
}));
const row = (n: string) => { const e = byName(n); return e ? Object.fromEntries(metrics.map((m) => [m, e[m].pct])) : "missing"; };
console.log(JSON.stringify({
  src_lib_total: Object.fromEntries(metrics.map((m) => [m, { covered: d["total"]![m].covered, total: d["total"]![m].total, pct: d["total"]![m].pct }])),
  deterministic_core: { modules: CORE.length, ...aggregate(CORE) },
  core_modules: Object.fromEntries(CORE.map((n) => [n, row(n)])),
  server_modules: Object.fromEntries(SERVER.map((n) => [n, row(n)])),
}, null, 2));
