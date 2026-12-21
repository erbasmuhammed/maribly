// Text of a stored report as sent to the extraction model. Some stored texts are far longer than any model's context
// window (a CISA page bundling many advisories reached about 760,000 tokens), so every model rejected them and the
// item failed for good. The model sees the beginning of such a text, cut at a line break, with a note saying so;
// evidence quotes are still checked against the full stored text. Pure; tested in src/lib/reportText.test.ts.

/** Longest report text sent to the model, in characters (about 15,000 tokens; the technique lists take the rest). */
export const MAX_REPORT_CHARS = 60_000;

export function reportForPrompt(content: string, max = MAX_REPORT_CHARS): { text: string; truncated: boolean } {
  if (content.length <= max) return { text: content, truncated: false };
  const cut = content.slice(0, max);
  const lineBreak = cut.lastIndexOf("\n");
  const head = lineBreak > max * 0.8 ? cut.slice(0, lineBreak) : cut;
  return { text: `${head}\n\n[Report truncated: the first ${head.length.toLocaleString("en")} of ${content.length.toLocaleString("en")} characters are shown.]`, truncated: true };
}

/** Errors worth retrying after a while rather than counting as a failed analysis: every model was rate-limited or
 * overloaded, or (before texts were capped) the report was longer than the model's context window. */
export function isTransientAiFailure(message: string | null | undefined): boolean {
  if (!message) return false;
  const tried = triedStatuses(message);
  if (tried.length && chainOutcome(tried) === "retry") return true;
  return /\b429\b|rate or quota limit|overloaded \(HTTP 503\)|maximum context length|prompt too long|prompt_too_long/i.test(message);
}

/** HTTP statuses listed after "Tried:" in a chain failure message ("Tried: gemini: 503, mistral: 402."). */
export function triedStatuses(message: string): number[] {
  const tail = message.split(/Tried:\s*/).slice(1).join(" ");
  return [...tail.matchAll(/:\s*(\d{3}|error)\b/g)].map((m) => (m[1] === "error" ? 0 : Number(m[1])));
}

/** What to do when every model in the chain failed. Pause AI processing only when every model refused for billing or
 * access (401/402/403): that needs a person. When any model was only busy, rate-limited or unreachable, wait for the
 * next run. Anything else fails the item with its reason. One fallback without billing must not stop the whole
 * pipeline while the main model is briefly overloaded. */
export function chainOutcome(statuses: number[]): "pause" | "retry" | "fail" {
  if (!statuses.length) return "fail";
  if (statuses.every((s) => s === 401 || s === 402 || s === 403)) return "pause";
  if (statuses.some((s) => s === 0 || s === 408 || s === 429 || s >= 500)) return "retry";
  return "fail";
}

/** Plain-language version of a stored pause reason, for the banner. The raw text stays available as details. */
export function pauseSummary(reason: string): string {
  const tried = triedStatuses(reason);
  const all = tried.length ? tried : [...reason.matchAll(/\b(40[123]|429|5\d\d)\b/g)].slice(0, 1).map((m) => Number(m[1]));
  if (all.some((s) => s === 402)) return "an AI provider reported a billing or budget problem";
  if (all.some((s) => s === 401 || s === 403)) return "an AI provider rejected the access key";
  if (all.some((s) => s === 429)) return "the AI providers' usage limits were reached";
  if (all.some((s) => s >= 500)) return "the AI providers were overloaded";
  return "the AI providers could not process the request";
}
