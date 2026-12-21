import { describe, expect, it } from "vitest";
import { threatComponents, type Validated } from "@/lib/analysis";
import { attemptTimeoutMs, extractionFailureMessage, isTimeoutFailure, retryDelayMs } from "@/lib/extract.server";

const base = (over: Partial<Validated>): Pick<Validated, "ttps" | "cves" | "direct_components"> => ({ ttps: [], cves: [], direct_components: [], ...over });
const dc = (id: string, evidence_type?: "observed_activity" | "vulnerability" | "guidance_or_mitigation" | "hypothetical_threat") =>
  ({ component_id: id, confidence: 0.9, rationale: "", evidence_text: "x", ...(evidence_type ? { evidence_type } : {}), component_known: true, evidence_verified: true });
const ttp = (ids: string[], evidence_type: "observed_activity" | "vulnerability" | "guidance_or_mitigation" | "hypothetical_threat", id_valid = true) =>
  ({ framework: "ATT&CK ICS", id: "T0866", name: "Exploitation of Remote Services", evidence_text: "x", evidence_type, component_ids: ids, id_valid, status: id_valid ? "VALID" as const : "NAME_MISMATCH" as const, evidence_verified: true });

describe("threatComponents", () => {
  it("ignores a component that is only mentioned (product/deployment news)", () => {
    expect(threatComponents(base({ direct_components: [dc("1.1.3", "observed_activity")] })).size).toBe(0);
  });
  it("counts components targeted by a valid technique from observed activity", () => {
    const s = threatComponents(base({ direct_components: [dc("1.1.3"), dc("1.3.4")], ttps: [ttp(["1.1.3"], "observed_activity")] }));
    expect([...s]).toEqual(["1.1.3"]);
  });
  it("does not count guidance, hypothetical or invalid techniques", () => {
    expect(threatComponents(base({ direct_components: [dc("1.1.3")], ttps: [ttp(["1.1.3"], "guidance_or_mitigation")] })).size).toBe(0);
    expect(threatComponents(base({ direct_components: [dc("1.1.3")], ttps: [ttp(["1.1.3"], "hypothetical_threat")] })).size).toBe(0);
    expect(threatComponents(base({ direct_components: [dc("1.1.3")], ttps: [ttp(["1.1.3"], "observed_activity", false)] })).size).toBe(0);
  });
  it("counts a vulnerability-labelled component when the item has a checked CVE", () => {
    const cves = [{ id: "CVE-2024-1234", evidence_text: "x", status: "VALID" as const, evidence_verified: true }];
    expect([...threatComponents(base({ direct_components: [dc("1.1.3", "vulnerability")], cves }))]).toEqual(["1.1.3"]);
    expect(threatComponents(base({ direct_components: [dc("1.1.3", "observed_activity")], cves })).size).toBe(0);
  });
  it("applies a technique without component_ids to every direct component", () => {
    expect(threatComponents(base({ direct_components: [dc("1.1.3"), dc("1.3.4")], ttps: [ttp([], "vulnerability")] })).size).toBe(2);
  });
});

describe("extraction retry policy", () => {
  it("waits longer for provider overload than for a short rate-limit burst", () => {
    expect(retryDelayMs(503, 0, 0, 0)).toBe(10_000);
    expect(retryDelayMs(503, 1, 0, 0)).toBe(20_000);
    expect(retryDelayMs(429, 0, 0, 0)).toBe(2000);
    expect(retryDelayMs(429, 0, 30_000, 0)).toBe(30_000);
  });
  it("names the provider status in the saved failure text", () => {
    expect(extractionFailureMessage({ message: "AI error 503: {\"error\":{\"status\":\"UNAVAILABLE\"}}", status: 503 }, 3)).toMatch(/^AI provider overloaded \(HTTP 503\) after 3 attempts/);
    expect(extractionFailureMessage({ message: "The operation was aborted due to timeout", status: 0 }, 1)).toMatch(/^AI request timed out after 1 attempt;/);
  });
});

describe("extraction time budget", () => {
  it("leaves at least half of the remaining time to the fallbacks", () => {
    expect(attemptTimeoutMs(200_000, false)).toBe(100_000);
    expect(attemptTimeoutMs(60_000, false)).toBe(45_000);
    expect(attemptTimeoutMs(300_000, false)).toBe(120_000);
    expect(attemptTimeoutMs(70_000, true)).toBe(70_000);
    expect(attemptTimeoutMs(300_000, true)).toBe(120_000);
  });
  it("treats only an unanswered request as a timeout", () => {
    expect(isTimeoutFailure({ message: "The operation was aborted due to timeout", status: 0 })).toBe(true);
    expect(isTimeoutFailure({ message: "TimeoutError: signal timed out" })).toBe(true);
    expect(isTimeoutFailure({ message: "AI error 503: overloaded", status: 503 })).toBe(false);
    expect(isTimeoutFailure({ message: "Model returned no structured output.", status: 0 })).toBe(false);
  });
});

describe("extraction model chain", () => {
  it("adds Gemini fallbacks only for the Gemini endpoint and honours an explicit list", async () => {
    const { extractionModels } = await import("@/lib/llm.server");
    const env = process.env;
    process.env = { ...env, LLM_PROVIDER: "openai-compatible", LLM_BASE_URL: "https://generativelanguage.googleapis.com/v1beta/openai", EXTRACTION_MODEL: "gemini-3.8-flash" };
    delete process.env["EXTRACTION_FALLBACK_MODELS"];
    expect(extractionModels()).toEqual(["gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash", "gemini-3.5-flash-lite"]);
    process.env["EXTRACTION_FALLBACK_MODELS"] = "";
    expect(extractionModels()).toEqual(["gemini-3.8-flash"]);
    process.env = { ...env, LLM_PROVIDER: "anthropic", EXTRACTION_MODEL: "claude-x" };
    expect(extractionModels()).toEqual(["claude-x"]);
    process.env = env;
  });
});
