/**
 * Maribly seed script (run with `bun scripts/seed.ts`).
 *   1. Loads the ship architecture (data/architecture.json, schema_version 1.0).
 *   2. Loads curated Enterprise↔ICS technique equivalences and the feed source list.
 *   3. Runs the knowledge-base sync from the official MITRE URLs (ATT&CK Enterprise/ICS, ATLAS, EMB3D).
 * Optional: BASELINE_CSV=path/to/baseline.csv loads your own baseline threat model
 * (columns component_id,threat_id,framework,consequence,max_residual_risk,records).
 * Flags: --skip-kb (skip the MITRE download), --demo (only enable open-licence sources).
 * Requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY. Inserts no articles and no synthetic data.
 */
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { parseArchitecture, parseKnownThreats } from "../src/lib/architecture-parse";
import { isOpenLicenceSource } from "../src/lib/demo";

const url = process.env["SUPABASE_URL"], key = process.env["SUPABASE_SERVICE_ROLE_KEY"];
if (!url || !key) { console.error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (see .env.example)."); process.exit(1); }
const sb = createClient(url, key, { auth: { persistSession: false } });
const args = new Set(process.argv.slice(2));
const demo = args.has("--demo") || process.env["DEMO_MODE"] === "true";
const ok = <T extends { error: { message: string } | null }>(r: T, what: string) => { if (r.error) throw new Error(`${what}: ${r.error.message}`); return r; };

const archFile = process.env["ARCHITECTURE_JSON"] ?? "data/architecture.json";
const a = parseArchitecture(readFileSync(archFile, "utf8"));
const raw = JSON.parse(readFileSync(archFile, "utf8")) as { components: { id: string; short_name?: string; tech_profile?: unknown }[] };
const extra = new Map(raw.components.map((c) => [c.id, c]));
const rows = a.components.map((c, i) => ({ ...c, sort_order: i, baseline_risk_ids: [] as string[], short_name: extra.get(c.id)?.short_name ?? "", ...(extra.get(c.id)?.tech_profile ? { tech_profile: extra.get(c.id)!.tech_profile } : {}) }));
ok(await sb.from("components").upsert(rows as never, { onConflict: "id" }), "components");
ok(await sb.from("arch_edges").delete().neq("from_id", ""), "edges reset");
if (a.edges.length) ok(await sb.from("arch_edges").insert(a.edges.map((e) => ({ from_id: e.from, to_id: e.to, relation: e.relation, notes: e.notes }))), "edges");
ok(await sb.from("app_meta").upsert({ key: "architecture_import", value: { file: archFile, count: rows.length, edges: a.edges.length, at: new Date().toISOString(), schema_version: a.schema_version, architecture: a.architecture, source: a.source, notes: a.notes, layers: a.layers } }), "meta");
console.log(`Architecture: ${rows.length} components, ${a.edges.length} edges`);

const eq = JSON.parse(readFileSync("data/technique_equivalence_curated.json", "utf8")) as Record<string, string>[];
if (eq.length) ok(await sb.from("technique_equivalence").upsert(eq, { onConflict: "enterprise_id,ics_id" }), "equivalences");
console.log(`Curated equivalences: ${eq.length}`);

const sources = JSON.parse(readFileSync("data/sources.json", "utf8")) as { name: string; url: string; enabled: boolean }[];
const { data: have } = ok(await sb.from("feed_sources").select("name"), "sources");
const known = new Set((have ?? []).map((s: { name: string }) => s.name));
const add = sources.filter((s) => !known.has(s.name)).map((s) => ({ ...s, is_seed: true, enabled: demo ? isOpenLicenceSource(s.url) && s.enabled : s.enabled }));
if (add.length) ok(await sb.from("feed_sources").insert(add as never), "sources insert");
if (!known.has("Manual reports")) ok(await sb.from("feed_sources").insert({ name: "Manual reports", kind: "manual", url: "manual://reports", content_policy: "full", enabled: false, category: "Manual" } as never), "manual source");
console.log(`Feed sources added: ${add.length}${demo ? " (demo mode: only open-licence sources enabled)" : ""}`);

if (process.env["BASELINE_CSV"]) {
  const threats = parseKnownThreats(readFileSync(process.env["BASELINE_CSV"], "utf8"));
  ok(await sb.from("baseline_threats").delete().gte("id", 0), "baseline reset");
  for (let i = 0; i < threats.length; i += 500) ok(await sb.from("baseline_threats").insert(threats.slice(i, i + 500)), "baseline");
  console.log(`Baseline threat model: ${threats.length} rows`);
}

if (!args.has("--skip-kb")) {
  const { runKbSync } = await import("../src/lib/kb.server");
  for (const r of await runKbSync()) console.log(`KB ${r.framework}: ${r.count} techniques (version ${r.version})`);
}
console.log("Seed complete.");
