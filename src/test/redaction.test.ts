// Dataset 1.2.0: EMB3D names are withheld from redistributable data without changing any validation result.
// All names here are invented; the repository-wide check at the end fails if a real EMB3D name appears.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { nameHash, validateTtp, type Extraction, type KbEntry } from "@/lib/analysis";
import { withholdEmb3dModelNames } from "@/lib/redaction";
import { EMB3D_NAME_WITHHELD, withholdEmb3dNames } from "@/lib/baselineDerive";
import { emb3dNameHashes, scanForNames } from "@/lib/emb3dNameScan";
import { sha256Hex, stableStringify } from "@/lib/sha256";

const NAME = "Example Device Threat Name";
const kbWithName = new Map<string, KbEntry>([["EMB3D|TID-901", { framework: "EMB3D", technique_id: "TID-901", name: NAME, tactics: [], deprecated: false }]]);
const kbHashOnly = new Map<string, KbEntry>([["EMB3D|TID-901", { framework: "EMB3D", technique_id: "TID-901", name: "", tactics: [], deprecated: false, name_sha256: nameHash(NAME) }]]);
const kbNoName = new Map<string, KbEntry>([["EMB3D|TID-901", { framework: "EMB3D", technique_id: "TID-901", name: "", tactics: [], deprecated: false }]]);
const raw: Extraction = {
  ttps: [
    { framework: "EMB3D", id: "TID-901", name: NAME, evidence_text: "quoted evidence from the report text", rationale: "why" },
    { framework: "ATT&CK ICS", id: "T0812", name: "Kept Because Not EMB3D", evidence_text: "x" },
  ],
  cves: [], threat_actors: [], malware: [], affected_technologies: [], direct_components: [],
} as unknown as Extraction;

describe("withholding EMB3D names from stored model output", () => {
  it("replaces only EMB3D names, by their hash, and records what it did", () => {
    const { raw: out, redaction } = withholdEmb3dModelNames(raw);
    expect(out.ttps[0]).toMatchObject({ name: "", name_sha256: nameHash(NAME), rationale: "why", evidence_text: "quoted evidence from the report text" });
    expect(out.ttps[1]).toEqual(raw.ttps[1]);
    expect(redaction).toMatchObject({ emb3d_names_withheld: [{ technique: "TID-901", field: "extraction.raw.ttps[0].name", name_sha256: nameHash(NAME) }], raw_sha256_before: sha256Hex(stableStringify(raw)) });
    expect(JSON.stringify(out)).not.toContain(NAME);
  });
  it("is idempotent and leaves output without EMB3D names untouched", () => {
    const once = withholdEmb3dModelNames(raw).raw;
    expect(withholdEmb3dModelNames(once)).toEqual({ raw: once, redaction: null });
    const noEmb3d = { ...raw, ttps: [raw.ttps[1]!] };
    expect(withholdEmb3dModelNames(noEmb3d).raw).toBe(noEmb3d);
  });
  it("gives exactly the validation result the plain name gave, against a KB with names or with hashes only", () => {
    const withheld = (name: string) => ({ framework: "EMB3D", id: "TID-901", name: "", name_sha256: nameHash(name), evidence_text: "" });
    for (const kb of [kbWithName, kbHashOnly]) {
      expect(validateTtp(withheld(NAME), kb)).toMatchObject({ status: "VALID", id_valid: true, name_check: "hash" });
      expect(validateTtp(withheld("example-device THREAT name"), kb).status).toBe("VALID"); // normalised before hashing
      expect(validateTtp(withheld("Threat Name"), kb)).toMatchObject({ status: "NAME_MISMATCH", id_valid: false });
      expect(validateTtp({ framework: "EMB3D", id: "TID-901", name: NAME, evidence_text: "" }, kb).status).toBe("VALID");
    }
    expect(validateTtp(withheld(NAME), kbNoName)).toMatchObject({ status: "NAME_UNVERIFIED", id_valid: false });
    expect(validateTtp({ framework: "EMB3D", id: "TID-901", name: "", name_sha256: "not-a-hash", evidence_text: "" }, kbHashOnly).status).toBe("NAME_MISSING");
  });
});

describe("withholding EMB3D names from the baseline", () => {
  it("replaces the consequence of EMB3D rows only and keeps every count", () => {
    const rows = [
      { component_id: "1.1", threat_id: "TID-901", framework: "EMB3D", consequence: NAME, max_residual_risk: 2.5, records: 2 },
      { component_id: "1.1", threat_id: "T0812", framework: "ATT&CK ICS", consequence: "Inhibit Response Function", max_residual_risk: 1, records: 1 },
    ];
    const out = withholdEmb3dNames(rows);
    expect(out[0]).toEqual({ ...rows[0], consequence: EMB3D_NAME_WITHHELD });
    expect(out[1]).toBe(rows[1]);
  });
});

describe("EMB3D name scan", () => {
  const hashes = new Map([[sha256Hex("example device threat name"), "TID-901"]]);
  it("finds a name through its hash, whatever the case and punctuation, and reports the identifier and line", () => {
    expect(scanForNames("first line\nan Example-Device threat NAME here", hashes)).toEqual([{ technique: "TID-901", line: 2 }]);
    expect(scanForNames("example device threat", hashes)).toEqual([]);
  });
  it("finds no EMB3D name in the repository outside the allow-listed identifiers", { timeout: 60_000 }, () => {
    const root = process.cwd();
    const real = emb3dNameHashes(readFileSync(join(root, "repro/inputs/kb/emb3d-v2.0.1-ids.json"), "utf8"));
    const allow = new Set((JSON.parse(readFileSync(join(root, "release/emb3d-allowlist.json"), "utf8")) as { allowed: { technique: string }[] }).allowed.map((a) => a.technique));
    const files = execFileSync("git", ["ls-files"], { cwd: root, encoding: "utf8" }).split("\n").filter((f) => f && !/\.(png|jpe?g|gif|webp|ico|svg|woff2?|ttf|pdf)$/i.test(f));
    const violations: string[] = [];
    for (const f of files) {
      let text: string;
      try { text = readFileSync(join(root, f), "utf8"); } catch { continue; }
      for (const h of scanForNames(text, real)) if (!allow.has(h.technique)) violations.push(`${f}:${h.line} ${h.technique}`);
    }
    expect(violations).toEqual([]);
  });
});
