import { afterEach, expect, it, vi } from "vitest";
import { llmRetryInfo, toolCompletion } from "./llm.server";
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
it("pins Gemini thinking while keeping forced structured output and other providers' defaults", async () => {
  vi.stubEnv("LLM_PROVIDER", "openai-compatible"); vi.stubEnv("LLM_API_KEY", "test-only");
  const requests: Record<string, unknown>[] = [];
  vi.stubGlobal("fetch", vi.fn(async (_url, init) => {
    requests.push(JSON.parse(init.body));
    return new Response(JSON.stringify({choices:[{message:{tool_calls:[{function:{arguments:'{"ok":true}'}}]}}]}));
  }));
  const opts = { model:"gemini-3.8-flash", system:"s", user:"u", tool:{name:"record",description:"d",input_schema:{}},maxTokens:100 };
  vi.stubEnv("LLM_BASE_URL", "https://generativelanguage.googleapis.com/v1beta/openai");
  expect(await toolCompletion(opts)).toBe('{"ok":true}');
  expect(requests[0]).toMatchObject({reasoning_effort:"low",tool_choice:{type:"function",function:{name:"record"}}});
  vi.stubEnv("LLM_BASE_URL", "https://api.openai.com/v1");
  await toolCompletion({...opts,model:"example-model"});
  expect(requests[1]).not.toHaveProperty("reasoning_effort");
});

it("reads Gemini retry hints before the displayed error body is truncated", () => {
  const body = JSON.stringify([{ error: { message: "x".repeat(500), details: [
    { "@type": "type.googleapis.com/google.rpc.QuotaFailure", violations: [{ quotaId: "GenerateContentInputTokensPerModelPerMinute-FreeTier" }] },
    { "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay: "42.5s" },
  ] } }]);
  expect(llmRetryInfo(body, null)).toEqual({ quotaWindow: "minute", retryAfterMs: 42_500 });
  expect(llmRetryInfo(body, "60").retryAfterMs).toBe(60_000);
  expect(llmRetryInfo(body.replace("PerMinute", "PerDay"), null).quotaWindow).toBe("day");
  expect(llmRetryInfo("upstream error", "bad header")).toEqual({ quotaWindow: null, retryAfterMs: 0 });
  expect(llmRetryInfo("{}", "Wed, 21 Oct 2015 07:28:00 GMT", Date.parse("2015-10-21T07:27:00Z")).retryAfterMs).toBe(60_000);
});

it("routes provider-prefixed specs to that provider with its own key and adds configured free providers", async () => {
  const { autoFallbacks, extractionModels, resolveRoute, triageModels } = await import("./llm.server");
  vi.stubEnv("LLM_PROVIDER", "openai-compatible"); vi.stubEnv("LLM_API_KEY", "primary-test");
  vi.stubEnv("LLM_BASE_URL", "https://generativelanguage.googleapis.com/v1beta/openai");
  vi.stubEnv("EXTRACTION_MODEL", "gemini-3.8-flash"); vi.stubEnv("TRIAGE_MODEL", "gemini-3.5-flash-lite");
  vi.stubEnv("GROQ_API_KEY", "groq-test"); vi.stubEnv("OPENROUTER_API_KEY", "or-test"); vi.stubEnv("GROQ_TRIAGE_MODEL", "llama-small");
  expect(autoFallbacks("extraction")).toEqual(["groq:openai/gpt-oss-120b", "openrouter:meta-llama/llama-3.3-70b-instruct:free"]);
  expect(triageModels()).toEqual(["gemini-3.5-flash-lite", "groq:llama-small", "openrouter:meta-llama/llama-3.3-70b-instruct:free"]);
  expect(extractionModels().slice(-2)).toEqual(["groq:openai/gpt-oss-120b", "openrouter:meta-llama/llama-3.3-70b-instruct:free"]);
  expect(resolveRoute("groq:openai/gpt-oss-120b")).toMatchObject({ base: "https://api.groq.com/openai/v1", key: "groq-test", model: "openai/gpt-oss-120b" });
  expect(resolveRoute("openrouter:meta-llama/llama-3.3-70b-instruct:free").model).toBe("meta-llama/llama-3.3-70b-instruct:free");
  expect(resolveRoute("gemini-3.8-flash")).toMatchObject({ key: "primary-test", model: "gemini-3.8-flash" });
  expect(() => resolveRoute("mistral:mistral-small-latest")).toThrow(/MISTRAL_API_KEY/);
  vi.stubEnv("TRIAGE_FALLBACK_MODELS", "");
  expect(triageModels()).toEqual(["gemini-3.5-flash-lite"]);

  const urls: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: { body: string; headers: Record<string, string> }) => {
    urls.push(`${url} ${init.headers["Authorization"]} ${"reasoning_effort" in JSON.parse(init.body)}`);
    return new Response(JSON.stringify({ choices: [{ message: { tool_calls: [{ function: { arguments: "{}" } }] } }] }));
  }));
  await toolCompletion({ model: "groq:openai/gpt-oss-120b", system: "s", user: "u", tool: { name: "t", description: "d", input_schema: {} }, maxTokens: 10 });
  expect(urls[0]).toBe("https://api.groq.com/openai/v1/chat/completions Bearer groq-test false");
});
