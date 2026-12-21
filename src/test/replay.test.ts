// Reproducibility package: replaying the frozen dataset must give exactly the expected result.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { canonicalJson, replay } from "@/lib/replay";
import { loadDataset, readManifest, sha256, verifyManifest } from "@/lib/replayFiles";
import { parseKnownThreats, parseArchitecture } from "@/lib/architecture-parse";
import { componentRiskCounts } from "@/lib/baselineDerive";
import { explainDifferences } from "@/lib/replayDiff";

const DIR = join(process.cwd(), "repro");
const load = () => loadDataset(DIR);

describe("frozen dataset", { timeout: 30_000 }, () => {
  it("has every input file with the SHA-256 and size recorded in MANIFEST.json", () => {
    expect(verifyManifest(DIR)).toEqual([]);
  });

  it("replays to output identical to the current expected result (repro/expected/replay-output-v3.json)", () => {
    const { inputs, manifest } = load();
    const text = canonicalJson(replay(inputs));
    expect(sha256(text)).toBe(manifest.expected.sha256);
    expect(text).toBe(readFileSync(join(DIR, manifest.expected.path), "utf8"));
  });

  it("is deterministic: repeated runs and reordered inputs give the same output", () => {
    const { inputs } = load();
    const first = canonicalJson(replay(inputs));
    const reordered = { ...inputs, items: [...inputs.items].reverse(), baseline: [...inputs.baseline].reverse(), kb: [...inputs.kb].reverse() };
    expect(canonicalJson(replay(inputs))).toBe(first);
    expect(canonicalJson(replay(reordered))).toBe(first);
  });

  it("needs no network: replay never calls fetch", () => {
    const { inputs } = load();
    const original = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = (() => { calls++; throw new Error("network used"); }) as typeof fetch;
    try { replay(inputs); } finally { globalThis.fetch = original; }
    expect(calls).toBe(0);
  });

  it("covers every novelty label and the documented control cases", () => {
    const out = replay(load().inputs);
    expect(Object.values(out.findings.label_counts_qualified).every((n) => n > 0)).toBe(true);
    const item = (id: string) => out.items.find((i) => i.id.startsWith(id))!;
    expect(item("08").ttps).toEqual([]); // empty extraction
    expect(item("12").ttps.map((t) => t.status)).toContain("NAME_MISMATCH"); // invalid name kept out of findings
    expect(out.findings.qualified.some((f) => f.item.startsWith("12") && f.technique === "AML.T0010.003")).toBe(false);
    expect(out.findings.qualified.some((f) => f.item.startsWith("09"))).toBe(false); // routine GPS navigational warning
    // lwIP/MQTT advisory: Enterprise T1190 covered through its ICS equivalent, EMB3D TID-327 not in the baseline, on component 2.6
    const lwip = out.findings.qualified.filter((f) => f.item.startsWith("01"));
    expect(lwip.find((f) => f.technique === "T1190")).toMatchObject({ component_id: "2.6", novelty: "COVERED_BY_EQUIVALENT", covered_by: "T0866" });
    expect(lwip.find((f) => f.technique === "TID-327")).toMatchObject({ component_id: "2.6", novelty: "NEW_TO_MODEL" });
    // downstream context never becomes a finding
    expect(out.findings.qualified.every((f) => out.items.find((i) => i.id === f.item)!.direct_components.some((d) => d.component_id === f.component_id))).toBe(true);
  });

  it("agrees with the validation production stored at extraction time (technique status, quote and component checks)", () => {
    const m = readManifest(DIR);
    const out = replay(load().inputs);
    const key = (x: { framework?: string; id?: string; component_id?: string }) => x.component_id ?? `${x.framework}|${x.id}`;
    for (const f of m.files.filter((x) => x.role === "item")) {
      const it = JSON.parse(readFileSync(join(DIR, f.path), "utf8")) as { id: string; production_validation: { ttps: { framework: string; id: string; status: string | null; evidence_verified: boolean | null }[]; cves: { id: string; status: string | null; evidence_verified: boolean | null }[]; direct_components: { component_id: string; component_known: boolean | null; evidence_verified: boolean | null }[] } };
      const r = out.items.find((i) => i.id === it.id)!;
      const sort = <T extends { framework?: string; id?: string; component_id?: string }>(xs: T[]) => [...xs].sort((a, b) => key(a).localeCompare(key(b)));
      expect(sort(r.ttps.map((t) => ({ framework: t.framework, id: t.id, status: t.status, evidence_verified: t.evidence_verified })))).toEqual(sort(it.production_validation.ttps));
      expect(sort(r.cves.map((c) => ({ id: c.id, status: c.status, evidence_verified: c.evidence_verified })))).toEqual(sort(it.production_validation.cves));
      expect(sort(r.direct_components.map((d) => ({ component_id: d.component_id, component_known: d.component_known, evidence_verified: d.evidence_verified })))).toEqual(sort(it.production_validation.direct_components));
    }
  });

  it("keeps the dataset 1.0.0 reference result unchanged and explains every difference to the 1.1.x result", () => {
    const m = readManifest(DIR);
    const [prev, v2] = m.previous_results ?? [];
    expect(prev).toMatchObject({ dataset_version: "1.0.0", path: "expected/replay-output.json", sha256: "0fece98b6c208d207b3a8f49af5e4753fd447ed67da0f021e8be57e6d0ac141d" });
    expect(v2).toMatchObject({ dataset_version: "1.1.1", path: "expected/replay-output-v2.json", sha256: "9f439b9bec12c2b675d3754db7c755d88ae160ea1824cd15ceb25576b3906140" });
    for (const p of [prev!, v2!]) expect(sha256(readFileSync(join(DIR, p.path)))).toBe(p.sha256);
    const before = JSON.parse(readFileSync(join(DIR, prev!.path), "utf8"));
    const after = JSON.parse(readFileSync(join(DIR, v2!.path), "utf8"));
    const selection = JSON.parse(readFileSync(join(DIR, "selection.json"), "utf8")) as { replaced: { slug: string; reason: string }[] };
    const recomputed = canonicalJson({ from: { dataset_version: "1.0.0", path: prev!.path }, to: { path: v2!.path }, ...explainDifferences(before, after, selection.replaced) });
    expect(recomputed).toBe(readFileSync(join(DIR, "expected/v1-to-v2-differences.json"), "utf8"));
    expect(JSON.parse(recomputed).unexplained).toEqual([]);
  });

  it("withholds EMB3D names in dataset 1.2.0 without changing any status, finding or gap (only the baseline fingerprint)", () => {
    const m = readManifest(DIR);
    const v2 = m.previous_results![1]!;
    const before = JSON.parse(readFileSync(join(DIR, v2.path), "utf8"));
    const after = JSON.parse(canonicalJson(replay(load().inputs)));
    const d = explainDifferences(before, after, [], { compareInputs: true, emb3dWithheld: true });
    expect(canonicalJson({ from: { dataset_version: "1.1.1", path: v2.path }, to: { path: m.expected.path }, ...d })).toBe(readFileSync(join(DIR, "expected/v2-to-v3-differences.json"), "utf8"));
    expect(d.unexplained).toEqual([]);
    expect(d.differences.map((x) => x.key)).toEqual(["baseline_fingerprint.sha256", "research_baseline_sha256"]);
    expect(after.items).toEqual(before.items);
    expect(after.findings).toEqual(before.findings);
    expect(after.gaps).toEqual(before.gaps);
  });

  it("verifies EMB3D technique names through hashes, without the names in the repository", () => {
    const out = replay(load().inputs);
    const emb3d = out.items.flatMap((i) => i.ttps.filter((t) => t.framework === "EMB3D"));
    expect(emb3d.length).toBeGreaterThan(0);
    expect(emb3d.every((t) => t.status === "VALID" && t.name_check === "hash" && t.official_name === null)).toBe(true);
  });

  it("redistributable dataset: EMB3D consequences withheld in the baseline and EMB3D model names replaced by hashes", () => {
    const { inputs, manifest } = load();
    expect(manifest.dataset["version"]).toBe("1.2.0");
    const emb3d = inputs.baseline.filter((r) => r.framework === "EMB3D");
    expect(emb3d).toHaveLength(441);
    expect(emb3d.every((r) => r.consequence === "EMB3D threat name withheld")).toBe(true);
    const ttps = inputs.items.flatMap((i) => i.extraction.raw.ttps ?? []).filter((t) => t.framework === "EMB3D");
    expect(ttps.length).toBeGreaterThan(0);
    expect(ttps.every((t) => t.name === "" && /^[0-9a-f]{64}$/.test(t.name_sha256 ?? ""))).toBe(true);
  });

  it("records the pinned knowledge-base versions and keeps EMB3D names out of the repository", () => {
    const { inputs } = load();
    expect(inputs.kb.map((k) => `${k.framework} ${k.version} ${k.techniques.length}`).sort()).toEqual(["ATLAS 2026.09 208", "ATT&CK Enterprise 20.0 867", "ATT&CK ICS 20.0 115", "EMB3D 2.0.1 81"]);
    const emb3d = inputs.kb.find((k) => k.framework === "EMB3D")!;
    expect(emb3d.names_included).toBe(false);
    expect(emb3d.techniques.every((t) => t.name === undefined && /^[0-9a-f]{64}$/.test(t.name_sha256 ?? ""))).toBe(true);
  });

  it("only contains openly licensed source text, each item with its licence and provenance", () => {
    const m = readManifest(DIR);
    for (const f of m.files.filter((x) => x.role === "item")) {
      const it = JSON.parse(readFileSync(join(DIR, f.path), "utf8")) as { source: { url: string; licence: string }; content: string; provenance: { content_sha256: string } };
      expect(new URL(it.source.url).hostname).toMatch(/(^|\.)(cisa\.gov|nvd\.nist\.gov|msi\.nga\.mil|arxiv\.org)$/);
      expect(it.source.licence.length).toBeGreaterThan(20);
      expect(sha256(it.content)).toBe(it.provenance.content_sha256);
    }
  });
});

describe("baseline derivation (1,319 rows from 1,453 risk instances)", () => {
  const rows = parseKnownThreats(readFileSync(join(DIR, "inputs/baseline/baseline-pasta-v1.0.3.csv"), "utf8"));
  const arch = parseArchitecture(readFileSync(join(DIR, "inputs/architecture.json"), "utf8"));

  it("has one row per (component, framework, identifier) and records summing to the retained risk instances", () => {
    expect(rows).toHaveLength(1319);
    expect(new Set(rows.map((r) => `${r.component_id}|${r.framework}|${r.threat_id}`)).size).toBe(1319);
    expect(rows.reduce((s, r) => s + r.records, 0)).toBe(1453);
    expect(Object.fromEntries(["ATLAS", "ATT&CK ICS", "EMB3D"].map((f) => [f, rows.filter((r) => r.framework === f).length]))).toEqual({ ATLAS: 34, "ATT&CK ICS": 844, EMB3D: 441 });
  });

  it("matches the per-component risk summaries stored in the architecture for all 34 components", () => {
    const counts = componentRiskCounts(rows);
    for (const c of arch.components) {
      const k = counts.get(c.id)!;
      expect([c.id, k.distinct_threats, k.risk_records]).toEqual([c.id, c.risk_summary.distinct_threats, c.risk_summary.risk_records]);
      expect(Math.abs(k.max_residual_risk - c.risk_summary.max_residual_risk!)).toBeLessThanOrEqual(0.0005 + 1e-9);
    }
    expect(arch.components.reduce((s, c) => s + (c.risk_summary.distinct_threats ?? 0), 0)).toBe(1319);
    expect(arch.components.reduce((s, c) => s + (c.risk_summary.risk_records ?? 0), 0)).toBe(1453);
  });
});
