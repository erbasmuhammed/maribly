// Provenance: prompt hashes, knowledge-base and baseline fingerprints, append-only extraction history.
import { describe, expect, it } from "vitest";
import { baselineFingerprint, isAnalystAdded, kbFingerprint, promptProvenance, promptTagScheme, renderedTag, researchBaseline, templateTag, ADDED_FROM_NEWS } from "@/lib/provenance";
import { buildExtractionPrompt, extractionTemplate, PROMPT_VERSION, TOOL } from "@/lib/extractionPrompt";
import { isMissingColumnError, planExtractionVersion } from "@/lib/extractionHistory";
import { nameHash } from "@/lib/analysis";
import { sha256Hex } from "@/lib/sha256";
import { triagePrompt, triagePromptTag } from "@/lib/feed.server";
import { isCurrentTriage } from "@/lib/feed";

const comp = { id: "1.3.4", name: "GNSS / GPS Receiver", layer: "Layer 1", description: "Provides positioning.", keywords: ["GNSS"], upstream: [], downstream: [], baseline_risk_ids: [], component_class: { primary: "Embedded" } };
const kb = [{ framework: "ATT&CK ICS", technique_id: "T0830", name: "Adversary-in-the-Middle", tactics: ["collection"], deprecated: false }];

describe("prompt provenance", () => {
  const report = { title: "GPS spoofing", source: "CISA", content: "Spoofed GPS signals were observed near the port." };
  const render = (r = report, c = [comp], k = kb) => { const p = buildExtractionPrompt(r, c, k); const t = extractionTemplate(); return promptProvenance({ template_version: PROMPT_VERSION, template: `${t.system}\n${t.user}`, system: p.system, user: p.user, tool: p.tool, context: {} }); };

  it("hashes the exact rendered messages and tool schema with SHA-256, stably", () => {
    const a = render(), b = render();
    expect(a).toEqual(b);
    expect(a.prompt_sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(a.user_sha256).toBe(sha256Hex(`Title: ${report.title}\nSource: ${report.source}\n\nREPORT:\n${report.content}`));
    expect(a.tool_sha256).toBe(render().tool_sha256);
    expect(renderedTag(a)).toMatch(/^extract-v5#sha256:[0-9a-f]{16}$/);
  });
  it("changes when the report, the components or the knowledge base change, but the template hash does not", () => {
    const a = render();
    const r = render({ ...report, content: `${report.content} More.` });
    const c = render(report, [{ ...comp, description: "Changed." }]);
    const k = render(report, [comp], [...kb, { framework: "ATLAS", technique_id: "AML.T0043", name: "Craft Adversarial Data", tactics: [], deprecated: false }]);
    for (const x of [r, c, k]) { expect(x.prompt_sha256).not.toBe(a.prompt_sha256); expect(x.template_sha256).toBe(a.template_sha256); }
    expect(r.system_sha256).toBe(a.system_sha256);
    expect(c.system_sha256).not.toBe(a.system_sha256);
  });
  it("stores no prompt text, only hashes and sizes", () => {
    const p = render();
    expect(JSON.stringify(p)).not.toContain("Spoofed GPS signals");
    expect(p.user_chars).toBeGreaterThan(0);
  });
  it("identifies legacy, template and rendered tags", () => {
    expect(promptTagScheme("extract-v4#ea147c75be5c")).toBe("legacy-code-hash");
    expect(promptTagScheme("gemini-3.5-flash-lite (triage-v4#28222a51a1b5)")).toBe("legacy-code-hash");
    expect(promptTagScheme(renderedTag(render()))).toBe("sha256-rendered");
    expect(promptTagScheme(templateTag(render()))).toBe("sha256-template");
    expect(promptTagScheme("manual")).toBe("manual");
    expect(promptTagScheme(null)).toBe("unknown");
  });
  it("tags triage with a template hash that stays current and independent of the batch", () => {
    const tag = triagePromptTag();
    expect(tag).toMatch(/^triage-v5#tpl:[0-9a-f]{16}$/);
    expect(isCurrentTriage(`model (${tag})`)).toBe(true);
    expect(triagePrompt([], "{parts}")).not.toContain("### id=");
    expect(triagePrompt([{ id: "1", title: "T", text: "body", tech: [] }], "parts")).toContain("### id=1");
  });
  it("keeps the extraction tool schema unchanged", () => {
    expect(sha256Hex(JSON.stringify(TOOL))).toBe(sha256Hex(JSON.stringify(buildExtractionPrompt({ title: "", source: "", content: "" }, [], []).tool)));
  });
});

describe("knowledge-base and baseline fingerprints", () => {
  it("fingerprints each framework, identical whether names or only name hashes are present", () => {
    const full = [{ framework: "EMB3D", technique_id: "TID-327", name: "Example Device Threat Name", deprecated: false, kb_version: "2.0.1" }];
    const hashed = [{ framework: "EMB3D", technique_id: "TID-327", name: "", name_sha256: nameHash("Example Device Threat Name"), deprecated: false, kb_version: "2.0.1" }];
    expect(kbFingerprint(full)).toEqual(kbFingerprint(hashed));
    expect(kbFingerprint(full)["EMB3D"]).toMatchObject({ version: "2.0.1", technique_count: 1 });
    expect(kbFingerprint([{ ...full[0]!, deprecated: true }])["EMB3D"]!.sha256).not.toBe(kbFingerprint(full)["EMB3D"]!.sha256);
    expect(kbFingerprint([...full].reverse())).toEqual(kbFingerprint(full));
  });
  it("separates the frozen research baseline from analyst additions and hashes content independent of order", () => {
    const rows = [
      { component_id: "1.3.4", threat_id: "T0830", framework: "ATT&CK ICS", consequence: "Impair Process Control", max_residual_risk: 4.2, records: 2 },
      { component_id: "1.3.4", threat_id: "T0832", framework: "ATT&CK ICS", consequence: ADDED_FROM_NEWS, max_residual_risk: null, records: 0 },
      { component_id: "2.2", threat_id: "AML.T0015", framework: "ATLAS", consequence: "Evasion", max_residual_risk: 1, records: 1, origin: "analyst_added" },
    ];
    expect(rows.map(isAnalystAdded)).toEqual([false, true, true]);
    expect(researchBaseline(rows)).toHaveLength(1);
    const fp = baselineFingerprint(rows);
    expect(fp).toMatchObject({ rows: 3, records: 3, imported: 1, analyst_added: 2 });
    expect(baselineFingerprint([...rows].reverse()).sha256).toBe(fp.sha256);
    expect(baselineFingerprint(researchBaseline(rows)).sha256).not.toBe(fp.sha256);
    expect(isAnalystAdded({ consequence: ADDED_FROM_NEWS, origin: "imported" })).toBe(false); // explicit origin wins
  });
});

describe("append-only extraction history", () => {
  const review = (id: string, extraction_id: string, mapping_key: string) => ({ id, extraction_id, report_id: "r", mapping_type: "ttp", mapping_key, decision: "accept", corrected_component_id: null, notes: null });
  it("numbers the first analysis 1 and supersedes nothing", () => {
    expect(planExtractionVersion([], [], new Set())).toEqual({ version: 1, supersede: [], carry: [] });
  });
  it("adds a new version, supersedes the current one and carries forward only reviews that still apply", () => {
    const prev = [{ id: "e1", version: 1, superseded_at: "2026-10-19T00:00:00Z", created_at: "2026-10-18T00:00:00Z" }, { id: "e2", version: 2, superseded_at: null, created_at: "2026-10-19T00:00:00Z" }];
    const reviews = [review("old", "e1", "ATT&CK ICS|T0830"), review("keep", "e2", "ATT&CK ICS|T0830"), review("gone", "e2", "ATT&CK ICS|T0846")];
    const plan = planExtractionVersion(prev, reviews, new Set(["ttp|ATT&CK ICS|T0830"]));
    expect(plan.version).toBe(3);
    expect(plan.supersede).toEqual(["e2"]);
    expect(plan.carry).toEqual([{ report_id: "r", mapping_type: "ttp", mapping_key: "ATT&CK ICS|T0830", decision: "accept", corrected_component_id: null, notes: null, reviewer: null, carried_from_review_id: "keep" }]);
  });
  it("numbers rows written before versioning by creation order", () => {
    const prev = [{ id: "b", created_at: "2026-10-02T00:00:00Z" }, { id: "a", created_at: "2026-10-01T00:00:00Z" }];
    expect(planExtractionVersion(prev, [], new Set())).toMatchObject({ version: 3, supersede: ["a", "b"] });
  });
  it("recognises a database without the new columns", () => {
    expect(isMissingColumnError({ code: "42703", message: "column extractions.version does not exist" })).toBe(true);
    expect(isMissingColumnError({ code: "PGRST204", message: "Could not find the 'provenance' column of 'extractions'" })).toBe(true);
    expect(isMissingColumnError({ code: "23505", message: "duplicate key" })).toBe(false);
    expect(isMissingColumnError(null)).toBe(false);
  });
});
