/**
 * Seeds the local demo stack with openly licensed content only, for documentation screenshots:
 *   - architecture, curated equivalences and sources (via scripts/seed.ts --demo --skip-kb, run by this script);
 *   - the redistributable baseline (repro/inputs/baseline, EMB3D names withheld);
 *   - the pinned knowledge bases from repro/inputs/kb (EMB3D: identifiers only, no names);
 *   - the 12 frozen items of the reproducibility dataset (U.S. Government works, CVE records, arXiv CC0 metadata) with their
 *     stored model output, validated by the same functions as the replay;
 *   - one demo owner account "Analyst" (analyst@example.org) with a random password written to $DEMO_WORK/demo-login.txt.
 * Nothing else is invented: no relevance scores, summaries or reviews are added.
 *   set -a; . /tmp/maribly-demo/demo.env; set +a; DEMO_WORK=/tmp/maribly-demo bun scripts/dev/demo-stack/seed-demo.ts
 */
import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { propagate, validate } from "../../../src/lib/analysis";
import { crosswalkFromRows, sameNameEquivalences } from "../../../src/lib/kbParse";
import { kbEntries } from "../../../src/lib/replay";
import { loadDataset } from "../../../src/lib/replayFiles";

const url = process.env["SUPABASE_URL"]!, key = process.env["SUPABASE_SERVICE_ROLE_KEY"]!, work = process.env["DEMO_WORK"] ?? "/tmp/maribly-demo";
if (!url?.startsWith("http://127.0.0.1")) { console.error("Refusing: SUPABASE_URL must be the local demo gateway (http://127.0.0.1:…)."); process.exit(2); }
const sb = createClient(url, key, { auth: { persistSession: false } });
const ok = <T extends { error: { message: string } | null }>(r: T, what: string) => { if (r.error) throw new Error(`${what}: ${r.error.message}`); return r; };

// 1. Architecture, equivalences, sources (demo mode) and the redistributable baseline.
execFileSync("bun", ["scripts/seed.ts", "--demo", "--skip-kb"], { stdio: "inherit", env: { ...process.env, BASELINE_CSV: "repro/inputs/baseline/baseline-pasta-v1.0.3.csv" } });

// 2. Knowledge bases from the pinned compact files.
const { inputs } = loadDataset("repro");
const kbRows = kbEntries(inputs.kb);
ok(await sb.from("kb_techniques").delete().neq("technique_id", ""), "kb reset");
const kbInsert = kbRows.map((k) => ({ framework: k.framework, technique_id: k.technique_id, name: k.name, tactics: k.tactics, deprecated: k.deprecated, replaced_by: k.replaced_by ?? null, kb_version: k.kb_version, is_subtechnique: /\.\d{3}$/.test(k.technique_id) }));
for (let i = 0; i < kbInsert.length; i += 500) ok(await sb.from("kb_techniques").insert(kbInsert.slice(i, i + 500) as never), "kb");
for (const k of inputs.kb) ok(await sb.from("kb_sync").upsert({ framework: k.framework, kb_version: k.version, technique_count: k.techniques.length, source_url: "repro/inputs/kb (pinned)" } as never), "kb_sync");
const crosswalk = crosswalkFromRows(kbRows);
if (crosswalk.length) ok(await sb.from("kb_crosswalk").insert(crosswalk as never), "crosswalk");
const auto = sameNameEquivalences(kbRows);
if (auto.length) ok(await sb.from("technique_equivalence").upsert(auto as never, { onConflict: "enterprise_id,ics_id", ignoreDuplicates: true }), "equivalences");
console.log(`KB: ${kbRows.length} techniques; ${crosswalk.length} crosswalk rows; ${auto.length} same-name equivalences`);

// 3. The 12 frozen items.
const { data: sources } = ok(await sb.from("feed_sources").select("id,name"), "sources");
const sourceId = new Map((sources ?? []).map((s: { id: string; name: string }) => [s.name, s.id]));
const kbMap = new Map(kbRows.map((k) => [`${k.framework}|${k.technique_id}`, k]));
const componentIds = new Set(inputs.components.map((c) => c.id));
const now = Date.now();
for (const [i, it] of [...inputs.items].sort((a, b) => (b.source.published_date ?? "").localeCompare(a.source.published_date ?? "")).entries()) {
  const cves = new Map(Object.entries(it.extraction.cve_checks).map(([id, c]) => [id.toUpperCase(), c]));
  const v = validate(it.extraction.raw, it.content, componentIds, kbMap, cves);
  const prop = propagate(v.direct_components.filter((d) => d.component_known).map((d) => d.component_id), inputs.components, inputs.edges);
  const { data: rep } = ok(await sb.from("reports").insert({ source: it.source.name, title: it.title, url: it.source.url, published_date: it.source.published_date, content: it.content } as never).select("id").single(), "report");
  const reportId = (rep as { id: string }).id;
  ok(await sb.from("extractions").insert({ report_id: reportId, model: it.extraction.model, raw: it.extraction.raw, validated: v, propagation: prop, app_version: it.extraction.app_version, created_at: it.extraction.created_at } as never), "extraction");
  const fetched = new Date(now - (i + 1) * 3600e3).toISOString();
  ok(await sb.from("feed_items").insert({
    source_id: sourceId.get(it.source.name), url: it.source.url, url_hash: createHash("sha256").update(it.source.url).digest("hex"), title: it.title,
    summary: it.content.slice(0, 400), content: it.content, published_at: it.source.published_date ? `${it.source.published_date}T12:00:00Z` : null,
    fetched_at: fetched, status: "done", report_id: reportId, extraction_model: it.extraction.model, processed_at: fetched, integrated_at: fetched, integrated_trigger: "manual", app_version: it.extraction.app_version,
    // Marked as checked so the app never fetches a publisher's cover image (og:image) for the demo cards.
    image_checked_at: fetched,
  } as never), "feed item");
}
console.log(`Items: ${inputs.items.length} frozen items loaded`);

// 4. Provision the demo owner explicitly using the isolated stack’s service client.
const demoEmail = "analyst@example.org";
ok(await sb.from("user_invites").insert({ email: demoEmail, role: "viewer" }), "demo invitation");
const password = randomBytes(18).toString("base64url");
const res = await fetch(`${url}/auth/v1/admin/users`, { method: "POST", headers: { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json" }, body: JSON.stringify({ email: demoEmail, password, email_confirm: true, user_metadata: { full_name: "Analyst", name: "Analyst" } }) });
if (!res.ok) throw new Error(`demo user: ${res.status} ${await res.text()}`);
const user = await res.json() as { id: string };
ok(await sb.from("user_roles").update({ role: "owner" }).eq("user_id", user.id).select("user_id").single(), "assign demo owner");
writeFileSync(`${work}/demo-login.txt`, `${demoEmail}\n${password}\n`, { mode: 0o600 });
console.log(`Demo owner created; login in ${work}/demo-login.txt`);
