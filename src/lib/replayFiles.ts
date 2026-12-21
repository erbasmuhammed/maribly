// File loading for the offline replay (Node/Bun only; never imported by the web app).
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseArchitecture, parseKnownThreats } from "./architecture-parse";
import type { Component, EquivRow } from "./analysis";
import type { FrozenItem, KbCompact, ReplayInputs } from "./replay";

export type ManifestFile = { path: string; role: "architecture" | "kb" | "baseline" | "equivalences" | "item" | "licence" | "documentation"; sha256: string; bytes: number; licence: string; notes?: string };
export type PreviousResult = { dataset_version: string; path: string; sha256: string; manifest: string; produced_by_commit: string; reproduce: string; differences: string };
export type Manifest = { schema: string; dataset: Record<string, unknown>; files: ManifestFile[]; expected: { path: string; sha256: string }; previous_results?: PreviousResult[] };

export const sha256 = (b: Uint8Array | string) => createHash("sha256").update(b).digest("hex");

export function readManifest(dir: string): Manifest {
  return JSON.parse(readFileSync(join(dir, "MANIFEST.json"), "utf8")) as Manifest;
}

/** Every file listed in the manifest must exist with the recorded SHA-256 and size. Returns the problems found. */
export function verifyManifest(dir: string, m = readManifest(dir)): string[] {
  const problems: string[] = [];
  // Earlier reference results are kept unchanged as evidence and are checked too.
  for (const f of [...m.files, { ...m.expected, bytes: -1 }, ...(m.previous_results ?? []).map((p) => ({ path: p.path, sha256: p.sha256, bytes: -1 }))]) {
    let b: Buffer;
    try { b = readFileSync(join(dir, f.path)); } catch { problems.push(`${f.path}: missing`); continue; }
    if (sha256(b) !== f.sha256) problems.push(`${f.path}: SHA-256 ${sha256(b)} differs from manifest ${f.sha256}`);
    if (f.bytes >= 0 && b.length !== f.bytes) problems.push(`${f.path}: ${b.length} bytes, manifest says ${f.bytes}`);
  }
  return problems;
}

export function architectureComponents(text: string): { components: Component[]; edges: { from_id: string; to_id: string }[] } {
  const a = parseArchitecture(text);
  return {
    components: a.components.map((c) => ({ ...c, baseline_risk_ids: [] })),
    edges: a.edges.map((e) => ({ from_id: e.from, to_id: e.to })),
  };
}

/** Loads a frozen dataset. `baselinePath` (absolute or relative to the working directory) replaces the dataset's baseline. */
export function loadDataset(dir: string, opts: { baselinePath?: string } = {}): { inputs: ReplayInputs; manifest: Manifest } {
  const m = readManifest(dir);
  const read = (p: string) => readFileSync(join(dir, p), "utf8");
  const one = (role: ManifestFile["role"]) => { const f = m.files.filter((x) => x.role === role); if (f.length !== 1) throw new Error(`Manifest needs exactly one ${role} file`); return f[0]!.path; };
  const { components, edges } = architectureComponents(read(one("architecture")));
  const kb = m.files.filter((f) => f.role === "kb").map((f) => JSON.parse(read(f.path)) as KbCompact);
  const items = m.files.filter((f) => f.role === "item").map((f) => JSON.parse(read(f.path)) as FrozenItem);
  const curatedEquivalences = (JSON.parse(read(one("equivalences"))) as EquivRow[]).map((e) => ({ ...e, notes: e.notes ?? "" }));
  const baseline = parseKnownThreats(opts.baselinePath ? readFileSync(opts.baselinePath, "utf8") : read(one("baseline")));
  return { inputs: { items, components, edges, kb, curatedEquivalences, baseline }, manifest: m };
}
