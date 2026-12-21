import { describe, expect, it } from "vitest";
import { chainOutcome, isTransientAiFailure, MAX_REPORT_CHARS, pauseSummary, reportForPrompt, triedStatuses } from "./reportText";

describe("report text sent to the model", () => {
  it("leaves ordinary reports unchanged", () => {
    const text = "line one\nline two";
    expect(reportForPrompt(text)).toEqual({ text, truncated: false });
    expect(reportForPrompt("x".repeat(MAX_REPORT_CHARS)).truncated).toBe(false);
  });
  it("cuts very long reports at a line break and says so", () => {
    const line = "a".repeat(99) + "\n";
    const long = line.repeat(1000); // 100,000 characters
    const r = reportForPrompt(long);
    expect(r.truncated).toBe(true);
    expect(r.text.length).toBeLessThan(MAX_REPORT_CHARS + 200);
    expect(r.text).toMatch(/\[Report truncated: the first 59,999 of 100,000 characters are shown\.\]$/);
    expect(long.startsWith(r.text.split("\n\n[Report truncated")[0]!)).toBe(true);
  });
  it("cuts mid-line when there is no line break near the end", () => {
    const r = reportForPrompt("b".repeat(70_000));
    expect(r.text.startsWith("b".repeat(MAX_REPORT_CHARS))).toBe(true);
  });
});

describe("transient AI failures", () => {
  it("recognises rate limits, overload and context-length errors", () => {
    expect(isTransientAiFailure("AI rate or quota limit (HTTP 429) after 6 attempts; nothing was saved.")).toBe(true);
    expect(isTransientAiFailure('AI error 400: {"message":"Prompt 760091 > 262144 maximum context length"} Tried: gemini: 429')).toBe(true);
    expect(isTransientAiFailure("AI provider overloaded (HTTP 503) after 2 attempts")).toBe(true);
  });
  it("does not retry real failures forever", () => {
    expect(isTransientAiFailure("Item not found")).toBe(false);
    expect(isTransientAiFailure("AI error 401: invalid key")).toBe(false);
    expect(isTransientAiFailure(null)).toBe(false);
  });
});

describe("model chain failures", () => {
  const real = 'AI error 402: {"type":"billing_no_api_budget_configured"} Tried: gemini-3.8-flash: 503, gemini-3.6-flash: 503, groq:openai/gpt-oss-120b: 413, mistral:ministral-14b-2512: 402.';
  it("reads the statuses after Tried:", () => {
    expect(triedStatuses(real)).toEqual([503, 503, 413, 402]);
    expect(triedStatuses("a: error, b: 429")).toEqual([]);
    expect(triedStatuses("x Tried: a: error, b: 429.")).toEqual([0, 429]);
  });
  it("waits for the next run when the main model was only busy, even if a fallback has no billing", () => {
    expect(chainOutcome([503, 503, 413, 402])).toBe("retry");
    expect(isTransientAiFailure(real)).toBe(true);
  });
  it("pauses only when every model refused for billing or access", () => {
    expect(chainOutcome([402, 403, 401])).toBe("pause");
    expect(chainOutcome([402, 413])).toBe("fail");
    expect(chainOutcome([])).toBe("fail");
  });
  it("says in plain words why AI processing paused", () => {
    expect(pauseSummary(real)).toBe("an AI provider reported a billing or budget problem");
    expect(pauseSummary("AI error 401: invalid key")).toBe("an AI provider rejected the access key");
    expect(pauseSummary("something odd")).toBe("the AI providers could not process the request");
  });
});
