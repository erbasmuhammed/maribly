import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requireEditor } from "./editor-middleware";

export type BriefContent = {
  headline: string;
  whats_new: { text: string; item_ids: string[] }[];
  components: { component_id: string; text: string; item_ids: string[] }[];
  new_vs_baseline: { text: string; item_ids: string[] }[];
};

const UUID_RE = /\[?\(?(?:item_id\s*[=:]\s*)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\)?\]?/gi;
/** Removes raw ids from brief text and drops citations that are not in the input item set (deduplicated, order kept). */
export function sanitizeBrief(content: BriefContent, ids: string[]) {
  const valid = new Set(ids.map((x) => x.toLowerCase()));
  const clean = (a: string[]) => [...new Set((a ?? []).map((x) => x.trim().toLowerCase()).filter((x) => valid.has(x)))];
  const txt = (t: string) => (t ?? "").replace(UUID_RE, "").replace(/\s*\[\s*(?:,\s*)*\]/g, "").replace(/\s{2,}/g, " ").replace(/\s+([.,;:])/g, "$1").trim();
  content.headline = txt(content.headline);
  for (const k of ["whats_new", "components", "new_vs_baseline"] as const) (content[k] ?? []).forEach((b) => { b.text = txt(b.text); b.item_ids = clean(b.item_ids); });
  return content;
}

/** Evidence-backed AI brief over a feed's items for a time range. Counts against the daily AI cap. */
export const generateBrief = createServerFn({ method: "POST" })
  .middleware([requireEditor])
  .inputValidator((d) => z.object({
    feedKey: z.string().min(1).max(200), feedLabel: z.string().max(200), days: z.number().int().min(1).max(365),
    items: z.array(z.object({ id: z.string().uuid(), gapNotes: z.array(z.string().max(200)).max(30) })).min(1).max(40),
  }).parse(d))
  .handler(async ({ data }) => {
    const { serverDb } = await import("./db.server");
    const { extractionsLeftToday, pausedReason, bumpUsage } = await import("./feed.server");
    const { triageModel } = await import("./llm.server");
    const sb = serverDb();
    const paused = await pausedReason(sb);
    if (paused) throw new Error(`AI paused: ${paused}`);
    if ((await extractionsLeftToday(sb)) <= 0) throw new Error("Daily AI processing cap reached.");
    const ids = data.items.map((i) => i.id);
    const { data: rows } = await sb.from("feed_items").select("id,title,published_at,fetched_at,ai_summary,summary,report_id").in("id", ids);
    const reportIds = (rows ?? []).map((r) => r.report_id).filter((x): x is string => !!x);
    const { data: exs } = reportIds.length ? await sb.from("extractions").select("report_id,validated,created_at").in("report_id", reportIds).order("created_at", { ascending: false }) : { data: [] };
    const latest = new Map<string, { validated: unknown }>();
    (exs ?? []).forEach((e) => { if (!latest.has(e.report_id)) latest.set(e.report_id, e); });
    const ctx = (rows ?? []).map((r) => {
      const v = (r.report_id ? latest.get(r.report_id)?.validated : null) as { ttps?: { framework: string; id: string; official_name?: string | null; name: string }[]; cves?: { id: string }[]; direct_components?: { component_id: string; confidence: number }[] } | null;
      const notes = data.items.find((i) => i.id === r.id)?.gapNotes ?? [];
      return `### item_id=${r.id}\nTitle: ${r.title}\nDate: ${(r.published_at ?? r.fetched_at).slice(0, 10)}\nSummary: ${(r.ai_summary || r.summary || "").slice(0, 600)}\n` +
        `Components: ${(v?.direct_components ?? []).map((d) => `${d.component_id}@${d.confidence}`).join(", ") || "none"}\n` +
        `Techniques: ${(v?.ttps ?? []).map((t) => `${t.id} ${t.official_name ?? t.name}`).join("; ") || "none"}\nCVEs: ${(v?.cves ?? []).map((c) => c.id).join(", ") || "none"}\n` +
        `Baseline comparison: ${notes.join("; ") || "no gaps"}`;
    }).join("\n\n");

    const schema = { type: "object", additionalProperties: false, required: ["headline", "whats_new", "components", "new_vs_baseline"], properties: {
      headline: { type: "string" },
      whats_new: { type: "array", items: { type: "object", additionalProperties: false, required: ["text", "item_ids"], properties: { text: { type: "string" }, item_ids: { type: "array", items: { type: "string" } } } } },
      components: { type: "array", items: { type: "object", additionalProperties: false, required: ["component_id", "text", "item_ids"], properties: { component_id: { type: "string" }, text: { type: "string" }, item_ids: { type: "array", items: { type: "string" } } } } },
      new_vs_baseline: { type: "array", items: { type: "object", additionalProperties: false, required: ["text", "item_ids"], properties: { text: { type: "string" }, item_ids: { type: "array", items: { type: "string" } } } } },
    } };
    const input = `Write a short, neutral threat-intelligence brief for the feed "${data.feedLabel}" covering the last ${data.days} days. Use ONLY the items below; every statement must cite the item_id(s) it is based on in the item_ids field only — never write item ids, UUIDs or bracketed references in the text. Do not invent techniques, CVEs or components. Sections: headline (1 sentence), whats_new (max 5 bullets), components (affected component ids with one line each), new_vs_baseline (techniques/CVEs that are new to the baseline threat model or new for a component, based on the "Baseline comparison" lines). Max 25 words per bullet.\n\n${ctx}`;
    const { jsonCompletion, LlmError } = await import("./llm.server");
    let text: string;
    try { text = await jsonCompletion({ model: triageModel(), prompt: input, name: "brief", schema }); }
    catch (e) { if (e instanceof LlmError) throw new Error(e.status === 429 ? "AI is busy, try again in a minute." : e.status === 402 ? "AI credits exhausted." : e.message); throw e; }
    const content = JSON.parse(text) as BriefContent;
    sanitizeBrief(content, ids);
    await bumpUsage(sb, { extractions: 1 });
    const { data: saved } = await sb.from("feed_briefs").insert({ feed_key: data.feedKey, feed_label: data.feedLabel, range_days: data.days, model: triageModel(), content: content as never, item_ids: ids }).select("id,created_at").single();
    return { id: saved?.id ?? null, created_at: saved?.created_at ?? new Date().toISOString(), content };
  });

export type CveDetails = { id: string; description: string | null; cvss: { version: string; score: number; severity: string; vector: string } | null; cwes: string[]; products: string[]; published: string | null; error?: string };

/** NVD lookup for the CVE insight card. */
export const cveDetails = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().regex(/^CVE-\d{4}-\d{4,}$/i) }).parse(d))
  .handler(async ({ data }): Promise<CveDetails> => {
    const id = data.id.toUpperCase();
    try {
      const r = await fetch(`https://services.nvd.nist.gov/rest/json/cves/2.0?cveId=${id}`, { headers: { "User-Agent": "maritime-cti-mapper" } });
      if (!r.ok) return { id, description: null, cvss: null, cwes: [], products: [], published: null, error: `NVD ${r.status}` };
      type M = { cvssData: { version: string; baseScore: number; baseSeverity?: string; vectorString: string }; baseSeverity?: string };
      const j = (await r.json()) as { vulnerabilities?: { cve: { published?: string; descriptions?: { lang: string; value: string }[]; metrics?: Record<string, M[]>; weaknesses?: { description: { value: string }[] }[]; configurations?: { nodes: { cpeMatch: { criteria: string }[] }[] }[] } }[] };
      const c = j.vulnerabilities?.[0]?.cve;
      if (!c) return { id, description: null, cvss: null, cwes: [], products: [], published: null, error: "Not found in NVD" };
      const m = c.metrics?.["cvssMetricV40"]?.[0] ?? c.metrics?.["cvssMetricV31"]?.[0] ?? c.metrics?.["cvssMetricV30"]?.[0] ?? c.metrics?.["cvssMetricV2"]?.[0];
      const products = new Set<string>();
      c.configurations?.forEach((cf) => cf.nodes.forEach((n) => n.cpeMatch.forEach((p) => { const s = p.criteria.split(":"); if (s[3] && s[4]) products.add(`${s[3]} ${s[4]}`.replace(/_/g, " ")); })));
      return {
        id, published: c.published ?? null, description: c.descriptions?.find((d) => d.lang === "en")?.value ?? null,
        cvss: m ? { version: m.cvssData.version, score: m.cvssData.baseScore, severity: m.cvssData.baseSeverity ?? m.baseSeverity ?? "", vector: m.cvssData.vectorString } : null,
        cwes: [...new Set(c.weaknesses?.flatMap((w) => w.description.map((d) => d.value)) ?? [])],
        products: [...products].slice(0, 30),
      };
    } catch (e) {
      return { id, description: null, cvss: null, cwes: [], products: [], published: null, error: (e as Error).message };
    }
  });
