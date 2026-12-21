/**
 * Builds the pinned, compact MITRE knowledge-base files used by the offline replay (repro/inputs/kb).
 *
 *   bun scripts/repro/build-kb.ts            # download the pinned releases, verify SHA-256, write compact files
 *   bun scripts/repro/build-kb.ts --emb3d-names   # also write full EMB3D names to repro/local/ (not committed)
 *
 * Needs network access only to raw.githubusercontent.com. The replay itself never downloads anything.
 * Every upstream file is fetched at a fixed git commit and its SHA-256 is checked before parsing, so a
 * changed upstream file stops the build instead of silently changing the knowledge base.
 * The parsers are the same ones the live knowledge-base sync uses (src/lib/kbParse.ts).
 */
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { parse as parseYaml } from "yaml";
import { parseAtlasDoc, parseAttackStix, parseEmb3dStix, type AtlasDoc, type KbParsed } from "../../src/lib/kbParse";
import { nameHash } from "../../src/lib/analysis";

export { KB_PINS } from "../../src/lib/kbPins";
import { KB_PINS, type KbPin as Pin } from "../../src/lib/kbPins";
const LICENCE_FILES = [
  { out: "LICENSE-ATTACK.txt", repository: "mitre-attack/attack-stix-data", commit: "20664a889568dce884a1dac0ec7b12ae3a199f51", path: "LICENSE.txt" },
  { out: "LICENSE-ATLAS.txt", repository: "mitre-atlas/atlas-data", commit: "3259f388d19cbcca11bacf12a0ef97f4198f711b", path: "LICENSE" },
];
const TERMS: Record<string, string> = {
  "ATT&CK Enterprise": "MITRE ATT&CK Terms of Use (see LICENSE-ATTACK.txt). © 2026 The MITRE Corporation. This work is reproduced and distributed with the permission of The MITRE Corporation.",
  "ATT&CK ICS": "MITRE ATT&CK Terms of Use (see LICENSE-ATTACK.txt). © 2026 The MITRE Corporation. This work is reproduced and distributed with the permission of The MITRE Corporation.",
  ATLAS: "Apache License 2.0, Copyright 2021-2026 MITRE (see LICENSE-ATLAS.txt).",
  EMB3D: "Identifiers and SHA-256 hashes of the normalised names only (names_included=false). EMB3D names and descriptions are not redistributed here: the EMB3D Terms of Use (https://emb3d.mitre.org/subtabs/terms-of-use.html) cover copies for internal business or commercial use with notice to MITRE; other uses need MITRE's permission. The hash lets the replay check a model-supplied name exactly without containing the name.",
};

const raw = (repository: string, commit: string, path: string) => `https://raw.githubusercontent.com/${repository}/${commit}/${path}`;
const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

async function download(url: string) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`HTTP ${r.status} for ${url}`);
  return new Uint8Array(await r.arrayBuffer());
}

function compact(pin: Pin, parsed: KbParsed, bytes: number, withNames: boolean) {
  const techniques = parsed.rows.map((r) => ({
    id: r.technique_id, ...(withNames ? { name: r.name, tactics: r.tactics } : { name_sha256: nameHash(r.name) }), deprecated: r.deprecated, replaced_by: r.replaced_by ?? null, is_subtechnique: r.is_subtechnique,
  })).sort((a, b) => a.id.localeCompare(b.id, "en"));
  return {
    schema: "maribly-kb-compact/2", framework: pin.framework, version: parsed.version || pin.release, names_included: withNames,
    source: { repository: pin.repository, tag: pin.tag, commit: pin.commit, path: pin.path, url: raw(pin.repository, pin.commit, pin.path), sha256: pin.sha256, bytes },
    terms: TERMS[pin.framework], technique_count: techniques.length, techniques,
  };
}

async function main() {
  const out = "repro/inputs/kb";
  const emb3dNames = process.argv.includes("--emb3d-names");
  mkdirSync(out, { recursive: true });
  for (const pin of KB_PINS) {
    const url = raw(pin.repository, pin.commit, pin.path);
    const body = await download(url);
    const got = sha256(body);
    if (got !== pin.sha256) throw new Error(`${pin.framework}: SHA-256 mismatch for ${url}\n  expected ${pin.sha256}\n  got      ${got}`);
    const text = new TextDecoder().decode(body);
    const parsed = pin.framework === "ATLAS" ? parseAtlasDoc(parseYaml(text, { maxAliasCount: -1 }) as AtlasDoc)
      : pin.framework === "EMB3D" ? parseEmb3dStix(JSON.parse(text) as { objects: Record<string, unknown>[] }, pin.release)
      : parseAttackStix(pin.framework, (JSON.parse(text) as { objects: Record<string, unknown>[] }).objects);
    const withNames = pin.framework !== "EMB3D";
    writeFileSync(`${out}/${pin.file}`, `${JSON.stringify(compact(pin, parsed, body.length, withNames), null, 1)}\n`);
    console.log(`${pin.framework} ${parsed.version || pin.release}: ${parsed.rows.length} techniques (${parsed.rows.filter((r) => r.deprecated).length} deprecated/revoked) -> ${out}/${pin.file}`);
    if (pin.framework === "EMB3D" && emb3dNames) {
      mkdirSync("repro/local", { recursive: true });
      writeFileSync("repro/local/emb3d-v2.0.1-full.json", `${JSON.stringify(compact(pin, parsed, body.length, true), null, 1)}\n`);
      console.log("EMB3D names written to repro/local/emb3d-v2.0.1-full.json (local use only, git-ignored)");
    }
  }
  for (const l of LICENCE_FILES) writeFileSync(`${out}/${l.out}`, await download(raw(l.repository, l.commit, l.path)));
  console.log("Licence files written.");
}

if (import.meta.main) await main();
