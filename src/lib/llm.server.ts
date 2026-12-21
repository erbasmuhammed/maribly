/**
 * Single LLM provider module. Every AI call in Maribly goes through here.
 *
 * Configuration (server environment):
 *   LLM_PROVIDER      anthropic | openai-compatible   (default: openai-compatible)
 *   LLM_API_KEY       provider key
 *   LLM_BASE_URL      optional; openai-compatible default https://api.openai.com/v1
 *   TRIAGE_MODEL      exact model id for triage and briefs
 *   EXTRACTION_MODEL  exact model id for extraction
 * Model ids should be pinned exact ids (no "latest" aliases) so results are reproducible.
 *
 * Cross-provider fallbacks: a model spec "groq:<model>", "openrouter:<model>", "mistral:<model>", "github:<model>",
 * "cerebras:<model>" or "gemini:<model>" is sent to that provider's OpenAI-compatible endpoint with its own key
 * (GROQ_API_KEY, OPENROUTER_API_KEY, MISTRAL_API_KEY, GITHUB_MODELS_TOKEN, CEREBRAS_API_KEY, GEMINI_API_KEY).
 * Unprefixed ids use the primary provider above. Every provider whose key is set is appended to the triage and
 * extraction chains automatically (default model per provider, override with e.g. GROQ_MODEL / GROQ_TRIAGE_MODEL),
 * unless TRIAGE_FALLBACK_MODELS / EXTRACTION_FALLBACK_MODELS list the chain explicitly. The spec actually used is
 * what gets stored with each item, so mixed-model runs stay traceable.
 */
export type LlmProvider = "anthropic" | "openai-compatible";

export const DEFAULT_TRIAGE_MODEL = "openai/gpt-6-astra";
export const DEFAULT_EXTRACTION_MODEL = "anthropic/claude-sonnet-5";

export class LlmError extends Error {
  constructor(message: string, public status = 0, public retryable = false, public retryAfterMs = 0, public quotaWindow: "minute" | "day" | null = null) { super(message); }
}

const env = (k: string) => (typeof process !== "undefined" ? process.env[k] : undefined) || "";

export function llmProvider(): LlmProvider {
  const p = env("LLM_PROVIDER").trim().toLowerCase();
  if (p === "anthropic" || p === "openai-compatible") return p;
  if (p) throw new LlmError(`Unknown LLM_PROVIDER "${p}" (use anthropic | openai-compatible)`);
  return "openai-compatible";
}
export const triageModel = () => env("TRIAGE_MODEL").trim() || DEFAULT_TRIAGE_MODEL;

const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta/openai";
/** Free-tier OpenAI-compatible providers, in the order they are tried after the primary chain. */
export const PRESETS: Record<string, { base: string; keyEnv: string; model: string; triage: string }> = {
  // Groq free plan (Oct 2026): gpt-oss-120b, 1K requests/day but 8K tokens/minute, so long extraction prompts
  // are refused (413) and move on; triage batches fit.
  groq: { base: "https://api.groq.com/openai/v1", keyEnv: "GROQ_API_KEY", model: "openai/gpt-oss-120b", triage: "openai/gpt-oss-120b" },
  cerebras: { base: "https://api.cerebras.ai/v1", keyEnv: "CEREBRAS_API_KEY", model: "llama-3.3-70b", triage: "llama-3.3-70b" },
  // Mistral free plan (Oct 2026): large/medium models are refused (403 tier) and small is rate-limited to zero;
  // ministral-14b-2512 answers and allows ~937K tokens/minute, enough for extraction prompts.
  mistral: { base: "https://api.mistral.ai/v1", keyEnv: "MISTRAL_API_KEY", model: "ministral-14b-2512", triage: "ministral-14b-2512" },
  github: { base: "https://models.github.ai/inference", keyEnv: "GITHUB_MODELS_TOKEN", model: "openai/gpt-4.1-mini", triage: "openai/gpt-4.1-mini" },
  openrouter: { base: "https://openrouter.ai/api/v1", keyEnv: "OPENROUTER_API_KEY", model: "meta-llama/llama-3.3-70b-instruct:free", triage: "meta-llama/llama-3.3-70b-instruct:free" },
  gemini: { base: GEMINI_BASE, keyEnv: "GEMINI_API_KEY", model: "gemini-3.5-flash-lite", triage: "gemini-3.5-flash-lite" },
};
const AUTO_ORDER = ["groq", "cerebras", "mistral", "github", "openrouter"] as const;

type Route = { provider: LlmProvider; model: string; base: string; key: string };
/** Where a model spec is sent: a "preset:model" spec goes to that provider, anything else to the primary provider. */
export function resolveRoute(spec: string): Route {
  const m = /^([a-z]+):(.+)$/.exec(spec.trim());
  const preset = m && PRESETS[m[1]!];
  if (m && preset) {
    const key = env(preset.keyEnv) || (m[1] === "gemini" && /generativelanguage\.googleapis\.com/.test(baseUrl()) ? env("LLM_API_KEY") : "");
    if (!key) throw new LlmError(`${m[1]} is in the model chain but ${preset.keyEnv} is not set.`, 401);
    return { provider: "openai-compatible", model: m[2]!, base: preset.base, key };
  }
  return { provider: llmProvider(), model: nativeModel(spec), base: baseUrl(), key: llmKey() };
}
/** Providers with a key set, as specs for the given job (env <NAME>_MODEL / <NAME>_TRIAGE_MODEL override the default). */
export function autoFallbacks(job: "triage" | "extraction"): string[] {
  return AUTO_ORDER.filter((n) => env(PRESETS[n]!.keyEnv)).map((n) => {
    const up = n.toUpperCase();
    const model = job === "triage" ? env(`${up}_TRIAGE_MODEL`) || PRESETS[n]!.triage : env(`${up}_MODEL`) || PRESETS[n]!.model;
    return `${n}:${model.trim()}`;
  });
}
const listEnv = (k: string) => { const raw = process.env[k]; return raw === undefined ? undefined : raw.split(",").map((x) => x.trim()).filter(Boolean); };
/** Triage chain: primary, then TRIAGE_FALLBACK_MODELS if set, otherwise every configured free provider. */
export function triageModels(): string[] {
  const primary = triageModel();
  const rest = listEnv("TRIAGE_FALLBACK_MODELS") ?? autoFallbacks("triage");
  return [primary, ...rest.filter((m) => m !== primary)];
}
export const extractionModel = () => env("EXTRACTION_MODEL").trim() || DEFAULT_EXTRACTION_MODEL;
/** Gemini free-tier models have separate small daily quotas; when the primary is overloaded or out of
 * quota the next model is tried. Override with EXTRACTION_FALLBACK_MODELS (comma-separated, may be empty). */
const GEMINI_FALLBACKS = ["gemini-3.6-flash", "gemini-3.5-flash", "gemini-3.5-flash-lite"];
export function extractionModels(): string[] {
  const primary = extractionModel();
  const raw = process.env["EXTRACTION_FALLBACK_MODELS"];
  const fallbacks = raw !== undefined ? raw.split(",").map((m) => m.trim()).filter(Boolean)
    : [...(llmProvider() === "openai-compatible" && /generativelanguage\.googleapis\.com/.test(baseUrl()) ? GEMINI_FALLBACKS : []), ...autoFallbacks("extraction")];
  return [primary, ...fallbacks.filter((m) => m !== primary)];
}
export function llmKey(): string {
  const k = env("LLM_API_KEY");
  if (!k) throw new LlmError("AI is not configured: set LLM_API_KEY.");
  return k;
}
export const llmConfigured = () => { try { llmKey(); return true; } catch { return false; } };
/** Provider-native id: direct providers do not use the "vendor/" prefix. */
const nativeModel = (m: string) => m.replace(/^(anthropic|openai)\//, "");
const baseUrl = () => (env("LLM_BASE_URL") || (llmProvider() === "anthropic" ? "https://api.anthropic.com/v1" : "https://api.openai.com/v1")).replace(/\/$/, "");
/** Gemini defaults to its own thinking budget; pin low effort for bounded CTI jobs.
 * https://ai.google.dev/gemini-api/docs/openai#thinking */
export const reasoningEffort = (route?: { provider: LlmProvider; base: string }) => {
  const r = route ?? { provider: llmProvider(), base: baseUrl() };
  return r.provider === "openai-compatible" && new URL(r.base).hostname === "generativelanguage.googleapis.com" ? "low" as const : undefined;
};

/** Gemini supplies RetryInfo/QuotaFailure in its JSON body, often without Retry-After. */
export function llmRetryInfo(body: string, retryAfter: string | null, now = Date.now()) {
  let delay = retryAfter ? (Number.isFinite(Number(retryAfter)) ? Number(retryAfter) * 1000 : Math.max(0, Date.parse(retryAfter) - now)) : 0;
  if (!Number.isFinite(delay)) delay = 0;
  let quotaWindow: "minute" | "day" | null = null;
  try {
    const parsed = JSON.parse(body);
    const errors = Array.isArray(parsed) ? parsed : [parsed];
    const details = errors.flatMap((e) => e?.error?.details ?? []);
    for (const detail of details) {
      if (String(detail["@type"]).endsWith("RetryInfo")) {
        const seconds = /^([\d.]+)s$/.exec(detail.retryDelay ?? "");
        if (seconds) delay = Math.max(delay, Number(seconds[1]) * 1000);
      }
    }
    const quota = JSON.stringify(details.filter((d) => String(d["@type"]).endsWith("QuotaFailure")));
    if (/PerDay|per_day/i.test(quota)) quotaWindow = "day";
    else if (/PerMinute|per_minute/i.test(quota)) quotaWindow = "minute";
  } catch { /* Non-JSON providers still use the HTTP header. */ }
  return { retryAfterMs: Math.max(0, delay), quotaWindow };
}

async function fail(res: Response): Promise<never> {
  const body = await res.text();
  const info = llmRetryInfo(body, res.headers.get("retry-after"));
  const hint = info.quotaWindow ? ` [quota window: ${info.quotaWindow}; retry after ${Math.ceil(info.retryAfterMs / 1000)}s]` : "";
  throw new LlmError(`AI error ${res.status}: ${body.slice(0, 400)}${hint}`, res.status, res.status === 429 || res.status >= 500, info.retryAfterMs, info.quotaWindow);
}

function anthropicHeaders(key: string): Record<string, string> {
  return { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" };
}

/** Structured JSON output matching `schema`. Returns the raw JSON text. */
export async function jsonCompletion(opts: { model: string; prompt: string; name: string; schema: Record<string, unknown>; timeoutMs?: number }): Promise<string> {
  const tool = { name: opts.name, description: "Return the result.", input_schema: opts.schema };
  return toolCompletion({ model: opts.model, system: "Answer by calling the tool exactly once.", user: opts.prompt, tool, maxTokens: 8000, ...(opts.timeoutMs ? { timeoutMs: opts.timeoutMs } : {}) });
}

export type ToolDef = { name: string; description: string; input_schema: Record<string, unknown> };

/** Forced tool call; returns the tool-argument JSON text. */
export async function toolCompletion(opts: { model: string; system: string; user: string; tool: ToolDef; maxTokens: number; timeoutMs?: number }): Promise<string> {
  const route = resolveRoute(opts.model), { key, model } = route, p = route.provider;
  const signal = AbortSignal.timeout(opts.timeoutMs ?? 60_000);
  if (p === "openai-compatible") {
    const effort = reasoningEffort(route);
    const res = await fetch(`${route.base}/chat/completions`, {
      method: "POST", signal, headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...(route.base.includes("openrouter.ai") ? { "X-Title": "Maribly" } : {}) },
      body: JSON.stringify({ model, max_tokens: opts.maxTokens, ...(effort ? { reasoning_effort: effort } : {}),
        messages: [{ role: "system", content: opts.system }, { role: "user", content: opts.user }],
        tools: [{ type: "function", function: { name: opts.tool.name, description: opts.tool.description, parameters: opts.tool.input_schema } }],
        tool_choice: { type: "function", function: { name: opts.tool.name } } }),
    });
    if (!res.ok) await fail(res);
    const j = (await res.json()) as { choices?: { message?: { tool_calls?: { function?: { arguments?: string } }[]; refusal?: string } }[] };
    const msg = j.choices?.[0]?.message;
    if (msg?.refusal) throw new LlmError("The model declined to process this input.");
    const args = msg?.tool_calls?.[0]?.function?.arguments;
    if (!args) throw new LlmError("Model returned no structured output.");
    return args;
  }
  // Anthropic Messages API, streamed.
  const res = await fetch(`${route.base}/messages`, {
    method: "POST", signal, headers: anthropicHeaders(key),
    body: JSON.stringify({ model, max_tokens: opts.maxTokens, stream: true,
      system: [{ type: "text", text: opts.system, cache_control: { type: "ephemeral" } }],
      tools: [opts.tool], tool_choice: { type: "tool", name: opts.tool.name },
      messages: [{ role: "user", content: opts.user }] }),
  });
  if (!res.ok || !res.body) await fail(res);
  const reader = res.body!.getReader();
  const dec = new TextDecoder();
  let buf = "", toolJson = "", stopReason = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let idx;
    while ((idx = buf.indexOf("\n\n")) >= 0) {
      const frame = buf.slice(0, idx); buf = buf.slice(idx + 2);
      for (const line of frame.split("\n")) {
        if (!line.startsWith("data:")) continue;
        const ev = JSON.parse(line.slice(5).trim());
        if (ev.type === "content_block_delta" && ev.delta?.type === "input_json_delta") toolJson += ev.delta.partial_json;
        if (ev.type === "message_delta" && ev.delta?.stop_reason) stopReason = ev.delta.stop_reason;
        if (ev.type === "error") throw new LlmError(ev.error?.message ?? "AI stream error", 0, ["overloaded_error", "api_error", "rate_limit_error"].includes(ev.error?.type));
      }
    }
  }
  if (stopReason === "refusal") throw new LlmError("The model declined to process this input.");
  if (!toolJson) throw new LlmError("Model returned no structured output.", 0, true);
  return toolJson;
}

/** Errors that say "this model or provider cannot serve the call now" — move to the next model in the chain:
 * quota/overload, unknown model, missing or rejected key, unsupported request (e.g. no forced tool calls). */
export const shouldTryNextModel = (status: number) => [400, 401, 402, 403, 404, 408, 413, 422, 429, 500, 502, 503, 504].includes(status);
