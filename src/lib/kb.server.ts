import { parse as parseYaml } from "yaml";
import { serverDb } from "./db.server";
import { createHash } from "node:crypto";
import { isStixObjectOfInterest, parseAtlasDoc, parseAttackStix, parseEmb3dStix, sameNameEquivalences, type AtlasDoc } from "./kbParse";
import { kbPinned, pinFor, pinnedUrl } from "./kbPins";
import { isMissingColumnError } from "./extractionHistory";

export type KbRow = {
  framework: string; technique_id: string; name: string; tactics: string[];
  description_short: string; is_subtechnique: boolean; deprecated: boolean; kb_version: string; synced_at: string; replaced_by?: string | null;
};

const STIX = {
  "ATT&CK Enterprise": "https://raw.githubusercontent.com/mitre-attack/attack-stix-data/master/enterprise-attack/enterprise-attack.json",
  "ATT&CK ICS": "https://raw.githubusercontent.com/mitre-attack/attack-stix-data/master/ics-attack/ics-attack.json",
} as const;
const ATLAS_BASE = "https://raw.githubusercontent.com/mitre-atlas/atlas-data/main/dist/v6/";


/**
 * Streams a STIX bundle and yields each top-level object of `objects` without
 * holding the whole (50MB+) file in memory.
 */
async function* streamStixObjects(url: string, hash?: ReturnType<typeof createHash>): AsyncGenerator<Record<string, unknown>> {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`Download failed ${res.status} for ${url}`);
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let depth = 0, inStr = false, esc = false, buf = "", capturing = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    hash?.update(value);
    const chunk = dec.decode(value, { stream: true });
    let start = capturing ? 0 : -1;
    for (let i = 0; i < chunk.length; i++) {
      const ch = chunk[i];
      if (inStr) {
        if (esc) esc = false; else if (ch === "\\") esc = true; else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') { inStr = true; continue; }
      if (ch === "{" || ch === "[") {
        depth++;
        if (depth === 3 && ch === "{") { capturing = true; start = i; }
      } else if (ch === "}" || ch === "]") {
        if (depth === 3 && capturing && ch === "}") {
          buf += chunk.slice(start, i + 1);
          try { yield JSON.parse(buf); } catch { /* skip malformed */ }
          buf = ""; capturing = false; start = -1;
        }
        depth--;
      }
    }
    if (capturing && start >= 0) buf += chunk.slice(start);
  }
}

/** Refuses a pinned download whose content differs from the recorded SHA-256. */
function checkPin(framework: string, sha256: string) {
  const pin = pinFor(framework);
  if (kbPinned() && pin && pin.sha256 !== sha256) throw new Error(`${framework}: pinned file SHA-256 mismatch (expected ${pin.sha256}, got ${sha256})`);
}
const sourceUrl = (framework: string, live: string) => { const pin = pinFor(framework); return kbPinned() && pin ? pinnedUrl(pin) : live; };

async function syncStix(framework: keyof typeof STIX, now: string) {
  // Keep only the objects the parser needs while streaming the (50MB+) bundle; hash every byte on the way.
  const url = sourceUrl(framework, STIX[framework]);
  const hash = createHash("sha256");
  const kept: Record<string, unknown>[] = [];
  for await (const o of streamStixObjects(url, hash)) if (isStixObjectOfInterest(o)) kept.push(o);
  const content_sha256 = hash.digest("hex");
  checkPin(framework, content_sha256);
  const { rows, version, crosswalk = [] } = parseAttackStix(framework, kept);
  return { rows: rows.map((r) => ({ ...r, synced_at: now })), version, url, content_sha256, crosswalk: crosswalk.map((c) => ({ ...c, synced_at: now })) };
}

const EMB3D_URL = "https://emb3d.mitre.org/assets/emb3d-stix-2.0.1.json";
const EMB3D_FALLBACK_URL = "https://raw.githubusercontent.com/mitre/emb3d/main/assets/emb3d-stix-2.0.1.json";
async function syncEmb3d(now: string) {
  const pinned = sourceUrl("EMB3D", "");
  let url = pinned || EMB3D_URL;
  let res = await fetch(url).catch(() => null);
  if (!pinned && !res?.ok) { url = EMB3D_FALLBACK_URL; res = await fetch(url); }
  if (!res?.ok) throw new Error(`EMB3D download failed ${res?.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  const content_sha256 = createHash("sha256").update(bytes).digest("hex");
  checkPin("EMB3D", content_sha256);
  // Per-object x_mitre_emb3d_version is the object's revision (1.0); the dataset release is in the bundle file name.
  const release = EMB3D_URL.match(/stix-([\d.]+)\.json/)?.[1] ?? "unknown";
  const { rows, version } = parseEmb3dStix(JSON.parse(new TextDecoder().decode(bytes)) as { objects: Record<string, unknown>[] }, release);
  return { rows: rows.map((r) => ({ ...r, synced_at: now })), version, url, content_sha256 };
}

async function syncAtlas(now: string) {
  let url = sourceUrl("ATLAS", "");
  if (!url) {
    const pointer = (await (await fetch(ATLAS_BASE + "ATLAS-latest.yaml")).text()).trim();
    const file = pointer.endsWith(".yaml") && !pointer.includes("\n") ? pointer : "ATLAS-latest.yaml";
    url = ATLAS_BASE + file;
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`ATLAS download failed ${res.status}`);
  const text = await res.text();
  const content_sha256 = createHash("sha256").update(text).digest("hex");
  checkPin("ATLAS", content_sha256);
  const { rows, version } = parseAtlasDoc(parseYaml(text, { maxAliasCount: -1 }) as AtlasDoc);
  return { rows: rows.map((r) => ({ ...r, synced_at: now })), version, url, content_sha256 };
}

export async function runKbSync() {
  const sb = serverDb();
  const now = new Date().toISOString();
  const results: { framework: string; count: number; version: string }[] = [];
  type Job = { rows: KbRow[]; version: string; url: string; content_sha256: string; crosswalk?: Record<string, unknown>[] };
  const jobs: [string, () => Promise<Job>][] = [
    ["ATT&CK Enterprise", () => syncStix("ATT&CK Enterprise", now)],
    ["ATT&CK ICS", () => syncStix("ATT&CK ICS", now)],
    ["ATLAS", () => syncAtlas(now)],
    ["EMB3D", () => syncEmb3d(now)],
  ];
  for (const [framework, job] of jobs) {
    const { rows, version, url, content_sha256, crosswalk } = await job();
    if (rows.length === 0) throw new Error(`No techniques parsed for ${framework}`);
    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await sb.from("kb_techniques").upsert(rows.slice(i, i + 500), { onConflict: "framework,technique_id" });
      if (error) throw new Error(error.message);
    }
    if (crosswalk) {
      await sb.from("kb_crosswalk").delete().eq("framework", framework);
      if (crosswalk.length) { const { error } = await sb.from("kb_crosswalk").insert(crosswalk as never); if (error) throw new Error(error.message); }
    }
    // Current version per framework, plus an append-only history so earlier analyses stay tied to their KB.
    const sync = { framework, kb_version: version, technique_count: rows.length, source_url: url, synced_at: now };
    const up = await sb.from("kb_sync").upsert({ ...sync, content_sha256 } as never);
    if (isMissingColumnError(up.error)) await sb.from("kb_sync").upsert(sync);
    await sb.from("kb_sync_history").insert({ ...sync, content_sha256, pinned: kbPinned() } as never).then(undefined, () => undefined);
    results.push({ framework, count: rows.length, version });
  }
  // Rebuild automatic Enterprise↔ICS "same name" equivalences (curated rows are left untouched).
  const auto = sameNameEquivalences(await loadKb());
  await sb.from("technique_equivalence").delete().eq("source", "auto");
  if (auto.length) await sb.from("technique_equivalence").upsert(auto, { onConflict: "enterprise_id,ics_id", ignoreDuplicates: true });
  return results;
}

export async function loadKb(): Promise<KbRow[]> {
  const sb = serverDb();
  const all: KbRow[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from("kb_techniques").select("*").range(from, from + 999);
    if (error) throw new Error(error.message);
    all.push(...(data as KbRow[]));
    if (!data || data.length < 1000) break;
  }
  return all;
}
