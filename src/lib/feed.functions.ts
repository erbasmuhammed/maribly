import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireEditor, requireOwner } from "./editor-middleware";

/** Manual fetch/triage fits one serverless request; full analyses use Process next separately.
 * AI-spending actions are owner-only: the scheduled run (every 3 hours) analyses news for everyone. */
export const fetchNow = createServerFn({ method: "POST" }).middleware([requireOwner]).handler(async () => {
  const { runIngestion } = await import("./feed.server");
  return runIngestion({ trigger: "manual", force: true, maxExtractions: 0, maxSources: 3, maxTriageItems: 10 });
});

/** Re-check relevant items with the current triage prompt (after the rule was tightened). */
export const retriageRelevant = createServerFn({ method: "POST" }).middleware([requireOwner]).handler(async () => {
  const { serverDb } = await import("./db.server");
  const { retriageOld } = await import("./feed.server");
  return retriageOld(serverDb(), 30);
});

/** One-off re-check of recently rejected items that look like incidents at maritime organisations (shore criterion). */
export const retriageRejectedShore = createServerFn({ method: "POST" }).middleware([requireOwner]).handler(async () => {
  const { serverDb } = await import("./db.server");
  const { retriageRejected } = await import("./feed.server");
  return retriageRejected(serverDb(), 30, 30);
});

/** One-off: apply the maritime + cyber filter to news items collected before it existed (no AI calls). */
export const refilterNews = createServerFn({ method: "POST" }).middleware([requireOwner]).handler(async () => {
  const { serverDb } = await import("./db.server");
  const { refilterNewsItems } = await import("./feed.server");
  return refilterNewsItems(serverDb());
});

/** Cover images for the items on screen (publisher og:image); one short request per article, URL only. */
export const fetchThumbnails = createServerFn({ method: "POST" }).middleware([requireEditor])
  .inputValidator((d) => z.object({ ids: z.array(z.string().uuid()).max(12) }).parse(d))
  .handler(async ({ data }) => {
    const { serverDb } = await import("./db.server");
    const { fillThumbnails } = await import("./feed.server");
    return fillThumbnails(serverDb(), data.ids);
  });

/** Check items already collected but not yet triaged; fetches nothing. Keyword pre-filter first, then batched AI triage. */
export const triageBacklog = createServerFn({ method: "POST" }).middleware([requireOwner]).handler(async () => {
  const { runIngestion } = await import("./feed.server");
  const { serverDb } = await import("./db.server");
  const r = await runIngestion({ trigger: "manual", force: false, maxExtractions: 0, maxSources: 0, maxTriageItems: 40 });
  const { count } = await serverDb().from("feed_items").select("id", { count: "exact", head: true }).eq("status", "queued");
  return { ...r, remaining: count ?? 0 };
});

/** Fetch one enabled source without spending AI credits or changing queued analyses. */
export const retrySource = createServerFn({ method: "POST" }).middleware([requireOwner])
  .inputValidator((d) => z.object({ sourceId: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const { runIngestion } = await import("./feed.server");
    return runIngestion({ trigger: "manual", force: true, maxExtractions: 0, maxSources: 1, maxTriageItems: 0, sourceId: data.sourceId });
  });

/** Runs the full pipeline on the highest-priority relevant item (or a given one), within the daily cap. */
export const processNext = createServerFn({ method: "POST" }).middleware([requireOwner])
  .inputValidator((d) => z.object({ itemId: z.string().uuid().optional() }).parse(d ?? {}))
  .handler(async ({ data }) => {
    const { serverDb } = await import("./db.server");
    const { processItem, extractionsLeftToday, pausedReason } = await import("./feed.server");
    const sb = serverDb();
    const paused = await pausedReason(sb);
    if (paused) return { done: true, reason: `AI paused: ${paused}` };
    if ((await extractionsLeftToday(sb)) <= 0) return { done: true, reason: "Daily AI processing cap reached." };
    let id = data.itemId;
    if (!id) {
      const { data: next } = await sb.from("feed_items").select("id").eq("status", "relevant").order("relevance", { ascending: false }).limit(1);
      id = next?.[0]?.id;
    } else {
      await sb.from("feed_items").update({ status: "relevant" }).eq("id", id).in("status", ["failed", "not_relevant"]);
    }
    if (!id) return { done: true, reason: "Queue is empty." };
    const r = await processItem(sb, id);
    return { done: false, itemId: id, ...r };
  });

/** Re-queue failed items for triage (or analysis if already triaged relevant). */
export const retryItem = createServerFn({ method: "POST" }).middleware([requireEditor])
  .inputValidator((d) => z.object({ itemId: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const { serverDb } = await import("./db.server");
    const sb = serverDb();
    const { data: it } = await sb.from("feed_items").select("relevance,triaged_at").eq("id", data.itemId).single();
    const { settings } = await import("./feed.server");
    const { retryFeedStatus } = await import("./feed");
    const cfg = await settings(sb);
    await sb.from("feed_items").update({ status: retryFeedStatus(it, cfg.threshold), error: null }).eq("id", data.itemId);
    return { ok: true };
  });

export const resumeAi = createServerFn({ method: "POST" }).middleware([requireEditor]).handler(async () => {
  const { serverDb } = await import("./db.server");
  await serverDb().from("app_meta").delete().eq("key", "feed_pause");
  return { ok: true };
});

/** Read-only reproducibility info: pinned model ids, prompt versions/hashes and which AI route is active. */
export const getPipelineSettings = createServerFn({ method: "GET" }).middleware([requireOwner]).handler(async ({ context }) => {
  // Stored analyses grouped by the build tag (v<version>+<commit>) that produced them.
  const { data: tags } = await context.supabase.from("extractions").select("app_version").limit(5000);
  const builds: Record<string, number> = {};
  for (const t of tags ?? []) { const k = t.app_version ?? "before version tagging"; builds[k] = (builds[k] ?? 0) + 1; }
  const f = await import("./feed.server");
  const x = await import("./extract.server");
  return {
    triage: { model: (await import("./llm.server")).triageModel(), prompt: f.triagePromptTag(), provider: x.extractionProvider() },
    extraction: { model: (await import("./llm.server")).extractionModel(), prompt: await x.extractionPromptTag(), provider: x.extractionProvider() },
    version: (await import("./version")).APP_VERSION, commit: (await import("./version")).APP_COMMIT,
    demoMode: (await import("./demo")).demoMode(), build: (await import("./version")).APP_BUILD_TAG,
    reasoning: (await import("./llm.server")).reasoningEffort() ?? "provider default",
    // Presence only, never the value.
    semanticScholarKey: !!process.env["SEMANTIC_SCHOLAR_API_KEY"],
    triageChain: (await import("./llm.server")).triageModels(), extractionChain: (await import("./llm.server")).extractionModels(),
    builds: Object.entries(builds).sort((a, b) => b[1] - a[1]).map(([tag, n]) => ({ tag, n })),
  };
});

/** Owner-only: send one tiny structured request to every model in the triage and extraction chains and report
 * which ones answer. Uses one request per model from each provider's free quota. */
export const testAiModels = createServerFn({ method: "POST" }).middleware([requireOwner])
  .inputValidator((d: unknown) => z.object({ models: z.array(z.string().max(120)).max(12).optional() }).optional().parse(d))
  .handler(async ({ data }) => {
  const { triageModels, extractionModels, jsonCompletion, LlmError } = await import("./llm.server");
  const models = data?.models?.length ? data.models : [...new Set([...triageModels(), ...extractionModels()])];
  const schema = { type: "object", additionalProperties: false, required: ["ok"], properties: { ok: { type: "boolean" } } };
  const out: { model: string; ok: boolean; ms: number; error: string | null }[] = [];
  for (const model of models) {
    const t = Date.now();
    try { const text = await jsonCompletion({ model, prompt: "Reply with ok=true.", name: "ping", schema }); out.push({ model, ok: JSON.parse(text).ok === true, ms: Date.now() - t, error: null }); }
    catch (e) { out.push({ model, ok: false, ms: Date.now() - t, error: e instanceof LlmError ? `${e.status || ""} ${e.message}`.trim().slice(0, 220) : String(e).slice(0, 220) }); }
  }
  return out;
});
