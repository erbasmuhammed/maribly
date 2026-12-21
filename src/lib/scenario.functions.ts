import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireOwner } from "./editor-middleware";
import { fmtClock, isScenarioKind, scenarioDefinition, scenarioSteps, scenarioArticleInput, scenarioEvidenceQuotes, pickScenarios, stripStepTitle } from "./scenario";

export const SCENARIO_PROMPT_VERSION = "scenario-v2";

export type ScenarioContent = {
  headline: string;
  steps: { at: number; text: string }[];
  grounding: string;
  assumptions: string[];
  mitigations: string[];
};

const schema = {
  type: "object", additionalProperties: false, required: ["headline", "steps", "grounding", "assumptions", "mitigations"],
  properties: {
    headline: { type: "string" },
    steps: { type: "array", items: { type: "object", additionalProperties: false, required: ["at", "text"], properties: { at: { type: "number" }, text: { type: "string" } } } },
    grounding: { type: "string" },
    assumptions: { type: "array", items: { type: "string" } },
    mitigations: { type: "array", items: { type: "string" } },
  },
} as const;

/** Keeps the narration on the fixed timeline: one text per template step, in order, trimmed. */
export function alignScenario(content: ScenarioContent, stepTimes: number[], titles: string[] = []): ScenarioContent {
  const byAt = new Map((content.steps ?? []).map((s) => [Math.round(s.at), (s.text ?? "").trim()]));
  const ordered = (content.steps ?? []).map((s) => (s.text ?? "").trim());
  const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
  return {
    headline: clip((content.headline ?? "").trim(), 160),
    steps: stepTimes.map((at, i) => ({ at, text: clip(stripStepTitle(byAt.get(at) ?? ordered[i] ?? "", titles[i]), 320) })).filter((s) => s.text),
    grounding: clip((content.grounding ?? "").trim(), 400),
    assumptions: (content.assumptions ?? []).map((a) => clip(a.trim(), 200)).filter(Boolean).slice(0, 5),
    mitigations: (content.mitigations ?? []).map((a) => clip(a.trim(), 200)).filter(Boolean).slice(0, 5),
  };
}

/**
 * AI narration of the fixed hypothetical scenario for one news item. The scenario type and timeline come from
 * scenario.ts; the model only words it and ties it to what the article says. Owner-only, counts against the
 * daily AI cap, stored in item_scenarios (never in findings, statistics or exports).
 */
export const generateScenario = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator((d) => z.object({ itemId: z.string().uuid(), kind: z.string().refine(isScenarioKind, "Unknown scenario kind").optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const { serverDb } = await import("./db.server");
    const { extractionsLeftToday, pausedReason, bumpUsage, shortHash } = await import("./feed.server");
    const { jsonCompletion, LlmError, triageModels, shouldTryNextModel } = await import("./llm.server");
    const { relatedComponents } = await import("./newsKind");
    const { APP_BUILD_TAG } = await import("./version");
    const sb = serverDb();
    const paused = await pausedReason(sb);
    if (paused) throw new Error(`AI paused: ${paused}`);
    if ((await extractionsLeftToday(sb)) <= 0) throw new Error("Daily AI processing cap reached.");

    const { data: it } = await sb.from("feed_items").select("id,title,summary,ai_summary,report_id").eq("id", data.itemId).maybeSingle();
    if (!it) throw new Error("News item not found.");
    const { data: ex } = it.report_id ? await sb.from("extractions").select("validated").eq("report_id", it.report_id).order("created_at", { ascending: false }).limit(1).maybeSingle() : { data: null };
    type V = Parameters<typeof relatedComponents>[0];
    const v = (ex?.validated ?? null) as V | null;
    const rel = relatedComponents(v);
    const quotes = scenarioEvidenceQuotes(v);
    const picks = pickScenarios(scenarioArticleInput(it, rel, v));
    const pick = data.kind ? picks.find((p) => p.kind === data.kind) : picks[0];
    if (!pick) throw new Error("No scenario applies to this item.");

    const { data: comps } = await sb.from("components").select("id,name");
    const name = (id: string) => comps?.find((c) => c.id === id)?.name ?? id;
    const def = scenarioDefinition(pick.kind);
    const steps = scenarioSteps(pick.kind, name, pick.components);
    const prompt = `You narrate a HYPOTHETICAL training scenario for an autonomous ship. It illustrates what the threat in a news item could do; it is not a report of what happened.

Rules:
- Keep exactly the timeline below: one step per entry, same "at" values (seconds), same order. Rewrite each step in plain English (max 40 words), present tense, without repeating the step title, without changing what happens or the components involved.
- You may add context from the article (region, attacker, equipment) only where the article states it. Never claim the article reports a collision, grounding or any event it does not describe.
- headline: one sentence starting with "What if". grounding: one or two sentences on what in the article this scenario builds on. assumptions: up to 4 short assumptions the scenario makes. mitigations: up to 4 concrete countermeasures for this ship.
- Do not invent CVEs, technique ids, vendors or casualties.

Article title: ${it.title}
Article summary: ${(it.ai_summary || it.summary || "").slice(0, 900)}
Verified quotes:
${quotes.slice(0, 8).map((q) => `- ${q.slice(0, 300)}`).join("\n") || "- none"}
Techniques: ${(v?.ttps ?? []).map((t) => `${t.id} ${t.official_name ?? t.name}`).join("; ") || "none"}

Scenario family: ${def.label}
Fixed outcome: ${def.outcome}
Required assumptions: ${def.assumptions.join(" ")}
Timeline (${def.label} on an autonomous ship):
${steps.map((s) => `at=${s.at} (${fmtClock(s.at)}) ${s.title}: ${s.detail}`).join("\n")}

Reference countermeasures: ${def.mitigations.join(" ")}`;

    let raw: string | null = null, used = "", last: unknown = null;
    for (const model of triageModels()) {
      try { raw = await jsonCompletion({ model, prompt, name: "scenario", schema: schema as unknown as Record<string, unknown> }); used = model; break; }
      catch (e) { last = e; if (e instanceof LlmError && shouldTryNextModel(e.status)) continue; break; }
    }
    if (raw === null) {
      const e = last;
      if (e instanceof LlmError) throw new Error(e.status === 429 ? "AI is busy, try again in a minute." : e.status === 402 ? "AI credits exhausted." : e.message);
      throw e instanceof Error ? e : new Error("Scenario generation failed");
    }
    const content = alignScenario(JSON.parse(raw) as ScenarioContent, steps.map((s) => s.at), steps.map((s) => s.title));
    await bumpUsage(sb, { extractions: 1 });
    const row = { item_id: it.id, kind: pick.kind, content: content as never, model: used, prompt_version: `${SCENARIO_PROMPT_VERSION}#${shortHash(prompt.slice(0, prompt.indexOf("Article title:")) + JSON.stringify(schema))}`, app_version: APP_BUILD_TAG, created_by: context.userId, created_at: new Date().toISOString() };
    // One narration per item and family (migration 20261013000000); before that migration the table is keyed by
    // item only, so fall back to replacing the item's single row.
    let { error } = await sb.from("item_scenarios").upsert(row, { onConflict: "item_id,kind" });
    if (error && /unique or exclusion constraint|ON CONFLICT/i.test(error.message)) ({ error } = await sb.from("item_scenarios").upsert(row));
    if (error) throw new Error(/item_scenarios/.test(error.message) ? "Scenario storage is not set up yet (run migration 0028)." : error.message);
    return { content, model: used, created_at: row.created_at };
  });
