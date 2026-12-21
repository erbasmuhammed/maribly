import { mappingKeys, propagate, validate, type Component, type Extraction, type KbEntry } from "./analysis";
import { serverDb } from "./db.server";
import { loadKb } from "./kb.server";
import { checkCves } from "./cve.server";
import { buildExtractionPrompt, extractionTemplate, PROMPT_VERSION, TOOL } from "./extractionPrompt";
import { isMissingColumnError, planExtractionVersion, type ReviewRow } from "./extractionHistory";
import { kbFingerprint, promptProvenance, renderedTag, templateTag } from "./provenance";
import { sha256Hex } from "./sha256";
export { PROMPT_VERSION } from "./extractionPrompt";
import { extractionModel, extractionModels, llmProvider, toolCompletion, LlmError, reasoningEffort, PRESETS } from "./llm.server";
import { APP_BUILD_TAG } from "./version";
import { chainOutcome, triedStatuses } from "./reportText";
export const extractionProvider = () => llmProvider();
export const extractionModelLabel = (model = extractionModel()) => {
  const preset = /^([a-z]+):/.exec(model)?.[1];
  const base = preset && PRESETS[preset] ? `${model} (openai-compatible)` // provider is in the spec itself
    : `${model} (${llmProvider()}${reasoningEffort() ? `; reasoning=${reasoningEffort()}` : ""})`;
  return model === extractionModel() ? base : `${base}; fallback from ${extractionModel()}`;
};
/** The prompt wording of this software version (template hash; per-item tags are SHA-256 of the rendered prompt). */
export function extractionTemplateProvenance() {
  const t = extractionTemplate();
  return promptProvenance({ template_version: PROMPT_VERSION, template: `${t.system}\n${t.user}`, system: t.system, user: t.user, tool: TOOL, context: {} });
}
export async function extractionPromptTag() {
  return templateTag(extractionTemplateProvenance());
}
class ExtractionFailure extends Error {
  constructor(message: string, public retryable = false, public retryAfterMs = 0, public status = 0, public quotaWindow: "minute" | "day" | null = null) { super(message); }
}
/** Backoff before the next attempt. Provider overload (503) clears more slowly than a
 * short rate-limit burst, so it waits longer; Retry-After always wins when larger. */
export function retryDelayMs(status: number, attempt: number, retryAfterMs = 0, jitter = Math.random()) {
  const base = status === 503 ? 10_000 * 2 ** attempt : 2000 * 2 ** attempt;
  return Math.max(retryAfterMs, base + jitter * 1000);
}
/** Final, readable failure text that keeps the provider status and body for diagnosis. */
export function extractionFailureMessage(e: { message: string; status?: number }, attempts: number) {
  const tries = `${attempts} attempt${attempts === 1 ? "" : "s"}`;
  if (e.status === 503) return `AI provider overloaded (HTTP 503) after ${tries}; nothing was saved. Retry later. ${e.message}`;
  if (e.status === 429) return `AI rate or quota limit (HTTP 429) after ${tries}; nothing was saved. Retry later. ${e.message}`;
  if (/aborted due to timeout|TimeoutError/i.test(e.message)) return `AI request timed out after ${tries}; nothing was saved. ${e.message}`;
  return e.message;
}

/** Time one model may spend on an analysis. Every model but the last leaves at least half of the remaining budget to
 * the fallbacks, so a provider that stops answering cannot use up the whole analysis. */
export function attemptTimeoutMs(remainingMs: number, lastModel: boolean) {
  return Math.min(120_000, lastModel ? remainingMs : Math.max(45_000, Math.floor(remainingMs / 2)));
}
/** A request that got no answer in time. Another try on the same model rarely helps; the next model in the chain might. */
export function isTimeoutFailure(e: { status?: number; message: string }) {
  return !e.status && /aborted due to timeout|TimeoutError/i.test(e.message);
}

async function callModel(system: string, user: string, timeoutMs: number, model = extractionModel()) {
  let toolJson: string;
  try { toolJson = await toolCompletion({ model, system, user, tool: TOOL, maxTokens: 16000, timeoutMs }); }
  catch (e) {
    if (e instanceof LlmError) throw new ExtractionFailure(e.message, e.retryable, e.retryAfterMs, e.status, e.quotaWindow);
    if (e instanceof Error && e.name === "TimeoutError") throw new ExtractionFailure(e.message, true, 0, 0);
    throw e;
  }
  const out = JSON.parse(toolJson) as Record<string, unknown>;
  // Models occasionally return nested arrays as JSON strings — normalise.
  for (const k of ["ttps", "cves", "threat_actors", "malware", "affected_technologies", "direct_components"]) {
    let v = out[k];
    if (typeof v === "string") { try { v = JSON.parse(v); } catch { v = []; } }
    out[k] = Array.isArray(v) ? v : [];
  }
  for (const t of out["ttps"] as Record<string, unknown>[]) if (typeof t["component_ids"] === "string") { try { t["component_ids"] = JSON.parse(t["component_ids"] as string); } catch { t["component_ids"] = []; } }
  return out as unknown as Extraction;
}


/** Full pipeline for one stored report: extraction -> KB validation -> mapping -> propagation (baseline comparison is computed at render time). */
export async function extractReport(reportId: string, opts: { deadline?: number; finishBy?: number } = {}) {
  const sb = serverDb();
  const { data: report, error: rErr } = await sb.from("reports").select("id,title,source,content").eq("id", reportId).single();
  if (rErr || !report) throw new Error("Report not found");
  const { data: comps, error: cErr } = await sb.from("components").select("id,name,layer,description,keywords,upstream,downstream,category,component_class,risk_summary,baseline_mitigations,baseline_risk_record_count,baseline_risk_ids,sort_order");
  if (cErr) throw new Error(cErr.message);
  const components = comps as Component[];
  const { data: edges } = await sb.from("arch_edges").select("from_id,to_id");
  const kbRows = await loadKb();
  if (kbRows.length === 0) throw new Error("Knowledge base is empty — run “Sync now” on the Knowledge base page first.");
  const prompt = buildExtractionPrompt(report, components, kbRows);
  const system = prompt.system, userMsg = prompt.user;
  // An empty, valid extraction is a legitimate negative/control result, not a failed response.
  let raw: Extraction | undefined;
  let usedModel = extractionModel();
  // Long reports need more than the triage timeout. Keep all attempts within one bounded serverless
  // request. Overload/quota moves to the next model; the final fallback may retry once
  // after overload or a minute quota. Daily quotas stop; Retry-After and the deadline are respected.
  // A scheduled run passes its own deadline so an analysis never outlives the serverless function.
  const deadline = Math.min(Date.now() + 200_000, opts.deadline ?? Infinity);
  const models = extractionModels();
  const failures: string[] = [];
  let lastError: ExtractionFailure | null = null;
  outer: for (const model of models) {
    const lastModel = model === models[models.length - 1];
    for (let attempt = 0; attempt < 2; attempt++) {
      const remaining = deadline - Date.now();
      if (remaining < 15_000) break outer;
      try { raw = await callModel(system, userMsg, attemptTimeoutMs(remaining, lastModel), model); usedModel = model; break outer; }
      catch (error) {
        if (!(error instanceof ExtractionFailure)) throw error;
        lastError = error;
        failures.push(`${model}: ${error.status || "error"}`);
        // No answer in time: move on to the next model instead of waiting for the same one again.
        if (isTimeoutFailure(error) && !lastModel) continue outer;
        // Unknown model, missing/rejected key or a request this provider cannot serve: next model.
        if ([400, 401, 402, 403, 404, 413, 422].includes(error.status)) continue outer;
        if ((error.status === 503 || error.status === 429) && !lastModel) continue outer;
        // On the final fallback, give a minute quota one full window to clear.
        // Daily/unknown quotas stop immediately; never loop until a daily reset.
        if (error.status === 429 && error.quotaWindow !== "minute") continue outer;
        if (attempt === 1) continue outer;
        if (!error.retryable) throw new Error(extractionFailureMessage(error, failures.length));
        const delay = Math.max(error.status === 429 ? 60_000 : 0, retryDelayMs(error.status, attempt, error.retryAfterMs));
        if (delay >= deadline - Date.now() - 30_000) continue outer;
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }
  if (!raw) {
    if (!lastError) throw new Error("AI extraction time budget reached; retry this item manually.");
    const err = new Error(`${extractionFailureMessage(lastError, failures.length)} Tried: ${failures.join(", ")}.`);
    // Every model was rate-limited or overloaded: nothing is wrong with the item, so the caller retries it later.
    // Any model that was only busy: retry later. Every model refusing for billing or access: pause AI processing.
    const outcome = chainOutcome(triedStatuses(err.message));
    throw Object.assign(err, { transient: outcome === "retry", aiPause: outcome === "pause" });
  }
  if (!raw) throw new Error("Extraction did not complete.");

  const kb = new Map<string, KbEntry>(kbRows.map((k) => [`${k.framework}|${k.technique_id}`, k]));
  // CVE lookups stop at the caller's hard limit; CVEs not checked in time stay UNCHECKED.
  const cveChecks = await checkCves((raw.cves ?? []).map((c) => c.id), opts.finishBy ?? Infinity);
  const validated = validate(raw, report.content, new Set(components.map((c) => c.id)), kb, cveChecks);
  const directIds = validated.direct_components.filter((d) => d.component_known).map((d) => d.component_id);
  const propagation = propagate(directIds, components, edges ?? []);

  // Provenance: hashes of the exact messages and schema sent, the knowledge base used and the run context.
  const { data: syncs } = await sb.from("kb_sync").select("*");
  const kbVersions = Object.fromEntries((syncs ?? []).map((k) => [k.framework, { version: k.kb_version, synced_at: k.synced_at, source_url: k.source_url, content_sha256: (k as { content_sha256?: string | null }).content_sha256 ?? null }]));
  const fingerprint = kbFingerprint(kbRows, Object.fromEntries((syncs ?? []).map((k) => [k.framework, k.kb_version])));
  const template = extractionTemplate();
  const provenance = promptProvenance({
    template_version: PROMPT_VERSION, template: `${template.system}\n${template.user}`, system, user: userMsg, tool: TOOL,
    context: {
      model: usedModel, provider: extractionModelLabel(usedModel), reasoning_effort: reasoningEffort() ?? null, max_tokens: 16000, temperature: "provider default (not sent)",
      components: components.length, components_sha256: sha256Hex(JSON.stringify(components.map((c) => [c.id, c.name, c.description, c.keywords, c.component_class]))),
      kb_fingerprint: fingerprint, report_content_sha256: sha256Hex(report.content), report_chars: report.content.length, app_version: APP_BUILD_TAG,
    },
  });

  // Append-only history: a new analysis is a new version; earlier versions and their reviews are kept.
  const now = new Date().toISOString();
  const keys = mappingKeys(validated, propagation);
  const base = { report_id: report.id, model: extractionModelLabel(usedModel), app_version: APP_BUILD_TAG, raw: raw as never, validated: validated as never, propagation: propagation as never, updated_at: now };
  const extractionId = await writeExtractionVersion(sb, report.id, base, { provenance, kb_versions: { versions: kbVersions, fingerprint } }, keys, now);
  return { extractionId, model: extractionModelLabel(usedModel), promptTag: renderedTag(provenance), provenance };
}

/** Re-runs only the deterministic validation (current rules and knowledge base) on the stored model output of the
 * current version, and stores the result as a new version. No AI call; the model output is copied unchanged. */
export async function revalidateExtraction(reportId: string) {
  const sb = serverDb();
  const { data: report } = await sb.from("reports").select("id,content").eq("id", reportId).single();
  if (!report) throw new Error("Report not found");
  const { data: cur } = await sb.from("extractions").select("id,model,raw,app_version").eq("report_id", reportId).order("created_at", { ascending: false }).limit(1);
  const prev = cur?.[0];
  if (!prev) throw new Error("No stored extraction to revalidate");
  const { data: comps } = await sb.from("components").select("id,name,layer,description,keywords,upstream,downstream,category,component_class,risk_summary,baseline_mitigations,baseline_risk_record_count,baseline_risk_ids,sort_order");
  const components = (comps ?? []) as Component[];
  const { data: edges } = await sb.from("arch_edges").select("from_id,to_id");
  const kbRows = await loadKb();
  const raw = prev.raw as unknown as Extraction;
  const kb = new Map<string, KbEntry>(kbRows.map((k) => [`${k.framework}|${k.technique_id}`, k]));
  const validated = validate(raw, report.content, new Set(components.map((c) => c.id)), kb, await checkCves((raw.cves ?? []).map((c) => c.id)));
  const propagation = propagate(validated.direct_components.filter((d) => d.component_known).map((d) => d.component_id), components, edges ?? []);
  const { data: syncs } = await sb.from("kb_sync").select("*");
  const fingerprint = kbFingerprint(kbRows, Object.fromEntries((syncs ?? []).map((k) => [k.framework, k.kb_version])));
  const now = new Date().toISOString();
  const base = { report_id: reportId, model: prev.model, app_version: APP_BUILD_TAG, raw: raw as never, validated: validated as never, propagation: propagation as never, updated_at: now };
  const provenance = { scheme: "revalidation-v1", ai_call: false, revalidated_from: prev.id, model_output_from_app_version: prev.app_version, rules_app_version: APP_BUILD_TAG };
  return writeExtractionVersion(sb, reportId, base, { provenance, kb_versions: { versions: Object.fromEntries((syncs ?? []).map((k) => [k.framework, { version: k.kb_version, synced_at: k.synced_at }])), fingerprint } }, mappingKeys(validated, propagation), now);
}

type Sb = ReturnType<typeof serverDb>;
/** Inserts the new version, marks earlier ones superseded and carries applicable reviews forward. Never updates
 * an earlier version's output and never deletes rows. Works before migration 20261020000000 (without the new
 * columns) by falling back to a plain insert; earlier rows are still kept. */
async function writeExtractionVersion(sb: Sb, reportId: string, base: Record<string, unknown>, extra: Record<string, unknown>, keys: Set<string>, now: string) {
  const prevQ = await sb.from("extractions").select("id,version,superseded_at,created_at").eq("report_id", reportId);
  const legacy = isMissingColumnError(prevQ.error);
  const prev = legacy ? ((await sb.from("extractions").select("id,created_at").eq("report_id", reportId)).data ?? []) : (prevQ.data ?? []);
  const { data: revs } = prev.length ? await sb.from("expert_reviews").select("id,extraction_id,report_id,mapping_type,mapping_key,decision,corrected_component_id,notes,reviewer").in("extraction_id", prev.map((p) => p.id)) : { data: [] };
  const plan = planExtractionVersion(prev as never, (revs ?? []) as ReviewRow[], keys);
  let ins = legacy ? null : await sb.from("extractions").insert({ ...base, ...extra, version: plan.version } as never).select("id").single();
  if (!ins || isMissingColumnError(ins.error)) ins = await sb.from("extractions").insert(base as never).select("id").single();
  if (ins.error || !ins.data) throw new Error(ins.error?.message ?? "Could not store the extraction.");
  const id = ins.data.id as string;
  if (plan.supersede.length) {
    const up = await sb.from("extractions").update({ superseded_at: now } as never).in("id", plan.supersede);
    if (up.error && !isMissingColumnError(up.error)) throw new Error(up.error.message);
  }
  if (plan.carry.length) {
    const rows = plan.carry.map((r) => ({ ...r, extraction_id: id, updated_at: now }));
    let r = await sb.from("expert_reviews").insert(rows as never);
    if (isMissingColumnError(r.error)) r = await sb.from("expert_reviews").insert(rows.map(({ carried_from_review_id: _c, ...x }) => x) as never);
    if (r.error) throw new Error(r.error.message);
  }
  return id;
}
