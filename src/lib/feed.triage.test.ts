import { expect, it, vi } from "vitest";
import { refilterNewsItems, triage } from "./feed.server";
import { maritimeKeywordScore } from "./feed";

const completion = vi.hoisted(() => vi.fn());
vi.mock("./llm.server", () => ({
  jsonCompletion: completion,
  triageModel: () => "test-model",
  triageModels: () => ["test-model"],
  shouldTryNextModel: () => false,
  LlmError: class extends Error {},
}));

/** Small in-memory query adapter: the test exercises both ingestion filters and the AI handoff. */
function database(items: Record<string, unknown>[], sources: Record<string, unknown>[]) {
  const tables: Record<string, Record<string, unknown>[]> = {
    feed_items: items, feed_sources: sources, components: [], feed_ai_usage: [], app_meta: [],
  };
  return {
    from(table: string) {
      let rows = tables[table]!;
      let patch: Record<string, unknown> | undefined;
      let single = false;
      const query = {
        select: () => query,
        order: () => query,
        eq: (key: string, value: unknown) => { rows = rows.filter((r) => r[key] === value); return query; },
        is: (key: string, value: unknown) => { rows = rows.filter((r) => (r[key] ?? null) === value); return query; },
        gte: (key: string, value: string) => { rows = rows.filter((r) => String(r[key] ?? "") >= value); return query; },
        not: (key: string, _op: string, value: unknown) => { rows = rows.filter((r) => (r[key] ?? null) !== value); return query; },
        in: (key: string, values: unknown[]) => { rows = rows.filter((r) => values.includes(r[key])); return query; },
        limit: (n: number) => { rows = rows.slice(0, n); return query; },
        range: (a: number, b: number) => { rows = rows.slice(a, b + 1); return query; },
        update: (value: Record<string, unknown>) => { patch = value; return query; },
        upsert: (value: Record<string, unknown>) => { tables[table] = [value]; rows = [value]; return query; },
        maybeSingle: () => { single = true; return query; },
        then: (resolve: (value: unknown) => unknown) => {
          if (patch) rows.forEach((r) => Object.assign(r, patch));
          return Promise.resolve({ data: single ? rows[0] ?? null : rows, error: null }).then(resolve);
        },
      };
      return query;
    },
  };
}

it("sends topical technology news to AI once; general security news without a maritime subject is filtered out first", async () => {
  const cases = [
    { id: "ics", category: "D · ICS / OT security", title: "PLC firmware authentication bypass" },
    { id: "ai", category: "F · AI / ML / autonomy", title: "Training data poisoning attack" },
    { id: "paper", category: "G · Academic papers", title: "Adversarial examples in neural networks" },
    { id: "general-ai", category: "E · General threat research", title: "Prompt injection attack on an LLM" },
    { id: "business", category: "E · General threat research", title: "Quarterly earnings and dividend announcement" },
    { id: "non-security", category: "F · AI / ML / autonomy", title: "Neural network product launch" },
  ];
  const items = cases.map((c) => ({ id: c.id, source_id: c.id, title: c.title,
    summary: "A public source summary with enough text for the security relevance check.",
    content: "", status: "queued", keyword_score: null, matched_terms: [] }));
  for (const c of cases) expect(maritimeKeywordScore(c.title).maritime).toBe(0);
  const filtered = ["business", "general-ai"];
  completion.mockResolvedValue(JSON.stringify({ items: cases.filter((c) => !filtered.includes(c.id)).map((c) => ({
    id: c.id, relevance: c.id === "non-security" ? 0.1 : 0.8,
    criterion: c.id === "non-security" ? "none" : "technology",
    reason: c.id === "non-security" ? "No security weakness or defence" : "Attack on shipboard technology",
    summary: "Source summary.",
  })) }));
  const sb = database(items, cases.map((c) => ({ id: c.id, category: c.category })));
  const result = await triage(sb as unknown as Parameters<typeof triage>[0], { threshold: 0.5, daily_cap: 40 });
  expect(result).toMatchObject({ considered: 4, gated: 2, ai: 4, passedTech: 3 });
  expect(completion).toHaveBeenCalledTimes(1);
  const prompt = completion.mock.calls[0]![0].prompt;
  for (const c of cases.filter((c) => !filtered.includes(c.id))) expect(prompt).toContain(`id=${c.id}`);
  for (const id of filtered) {
    expect(prompt).not.toContain(`id=${id}`);
    expect(items.find((r) => r.id === id)).toMatchObject({ status: "prefilter_rejected", triage_model: "maritime-cyber-filter", relevance_reason: expect.stringMatching(/no maritime/) });
  }
  expect(items.find((r) => r.id === "non-security")!.status).toBe("not_relevant");
  for (const item of items.filter((r) => !filtered.includes(r.id))) {
    expect(item.keyword_score).toBeGreaterThan(0);
    expect(item).toMatchObject({ triage_model: expect.stringContaining("triage-v5#") });
  }
});

it("lets an incident at a maritime organisation on shore through the general-source filter and stores it as shore", async () => {
  completion.mockReset();
  const items = [
    { id: "port", source_id: "news", title: "Ransomware attack disrupts container terminal operator", summary: "A container terminal operator confirmed a ransomware attack on its booking systems.", content: "", status: "queued", keyword_score: null, matched_terms: [] },
    { id: "retail", source_id: "news", title: "Ransomware attack hits retailer", summary: "A retail chain confirmed a ransomware attack on its stores and website.", content: "", status: "queued", keyword_score: null, matched_terms: [] },
  ];
  completion.mockResolvedValue(JSON.stringify({ items: [{ id: "port", relevance: 0.8, criterion: "shore", reason: "Ransomware at a terminal operator", summary: "Source summary." }] }));
  const sb = database(items, [{ id: "news", category: "E · General threat research" }]);
  await triage(sb as unknown as Parameters<typeof triage>[0], { threshold: 0.5, daily_cap: 40 });
  expect(items.find((r) => r.id === "retail")!.status).toBe("prefilter_rejected");
  expect(items.find((r) => r.id === "port")).toMatchObject({ status: "relevant", triage_criterion: "shore" });
  expect(completion.mock.calls[0]![0].prompt).toContain('criterion "shore"');
});

it("re-checks only rejected items that look like an incident at a maritime organisation, once", async () => {
  const { retriageRejected, isShoreRecheckCandidate } = await import("./feed.server");
  expect(isShoreRecheckCandidate("Ransomware attack hits ferry operator")).toBe(true);
  expect(isShoreRecheckCandidate("Ransomware attack hits retailer")).toBe(false);
  expect(isShoreRecheckCandidate("Port of Rotterdam opens new terminal")).toBe(false);
  completion.mockReset();
  const now = new Date().toISOString();
  const items = [
    { id: "ferry", title: "Ransomware attack hits ferry operator", summary: "A ferry operator confirmed a ransomware attack on its booking systems.", content: "", status: "not_relevant", fetched_at: now, triage_model: "m (triage-v4#abc)" },
    { id: "retail", title: "Ransomware attack hits retailer", summary: "A retailer confirmed an attack.", content: "", status: "not_relevant", fetched_at: now, triage_model: "m (triage-v4#abc)" },
    { id: "port-pre", title: "Hackers breach port community system", summary: "A port community system was breached by hackers.", content: "", status: "prefilter_rejected", fetched_at: now, triage_model: "strict-prefilter" },
  ];
  completion.mockResolvedValue(JSON.stringify({ items: [
    { id: "ferry", relevance: 0.8, criterion: "shore", reason: "Ransomware at a ferry operator", summary: "Source summary." },
    { id: "port-pre", relevance: 0.1, criterion: "none", reason: "Too vague", summary: "Source summary." },
  ] }));
  const tables = database(items, []);
  const r = await retriageRejected(tables as unknown as Parameters<typeof retriageRejected>[0], 30, 30);
  expect(r).toMatchObject({ candidates: 2, checked: 2, passed: 1, shore: 1, rejected: 1, remaining: 0 });
  expect(items.find((i) => i.id === "ferry")).toMatchObject({ status: "relevant", triage_criterion: "shore" });
  expect(items.find((i) => i.id === "port-pre")).toMatchObject({ status: "not_relevant", triage_model: expect.stringContaining("triage-v5#") });
  expect(items.find((i) => i.id === "retail")!.status).toBe("not_relevant");
  // Checked items are not sent again.
  completion.mockClear();
  expect(await retriageRejected(tables as unknown as Parameters<typeof retriageRejected>[0], 30, 30)).toMatchObject({ candidates: 0, checked: 0 });
  expect(completion).not.toHaveBeenCalled();
});

it("asks again for items a model left out of its answer, and queues them once more before marking them failed", async () => {
  completion.mockReset();
  const mk = (id: string, error: string | null = null) => ({ id, source_id: "ics", title: `PLC firmware flaw ${id}`, summary: "A public source summary with enough text for the security relevance check.", content: "", status: "queued", keyword_score: null, matched_terms: [], error });
  const items = [mk("a"), mk("b"), mk("c"), mk("d", "Triage returned no verdict; queued again.")];
  const v = (id: string) => ({ id, relevance: 0.8, criterion: "technology", reason: "PLC", summary: "Source summary." });
  completion
    .mockResolvedValueOnce(JSON.stringify({ items: [v("a")] }))          // batch answer leaves b, c, d out
    .mockResolvedValueOnce(JSON.stringify({ items: [v(" id=b ")] }));    // second ask returns b (echoed id)
  const sb = database(items, [{ id: "ics", category: "D · ICS / OT security" }]);
  await triage(sb as unknown as Parameters<typeof triage>[0], { threshold: 0.5, daily_cap: 40 });
  expect(completion).toHaveBeenCalledTimes(2);
  expect(items.map((i) => [i.id, i.status])).toEqual([["a", "relevant"], ["b", "relevant"], ["c", "queued"], ["d", "failed"]]);
  expect(items.find((i) => i.id === "d")!.error).toContain("twice");
});

it("drops maritime trade news without a cyber subject before the AI and re-filters earlier news items", async () => {
  completion.mockReset();
  const items = [
    { id: "rates", source_id: "mar", title: "Container rates to plummet in 2027", summary: "Forecast of freight rates.", content: "", status: "queued", keyword_score: null, matched_terms: [] },
    { id: "hack", source_id: "mar", title: "Shipping line hit by cyberattack", summary: "The carrier's booking systems are offline.", content: "", status: "queued", keyword_score: null, matched_terms: [] },
  ];
  completion.mockResolvedValue(JSON.stringify({ items: [{ id: "hack", relevance: 0.8, criterion: "shore", reason: "Cyberattack at a shipping line", summary: "Source summary." }] }));
  await triage(database(items, [{ id: "mar", category: "B · Maritime", kind: "rss" }]) as unknown as Parameters<typeof triage>[0], { threshold: 0.5, daily_cap: 40 });
  expect(items.find((r) => r.id === "rates")).toMatchObject({ status: "prefilter_rejected", relevance_reason: expect.stringMatching(/no cyber security term/) });
  expect(items.find((r) => r.id === "hack")!.status).toBe("relevant");

  const earlier = [
    { id: "old-ai", source_id: "news", title: "AI agents got root on Linux via kernel flaws", summary: "Researchers showed exploits.", status: "done", keyword_score: 0.3 },
    { id: "old-port", source_id: "news", title: "Ransomware hits the Port of Lisbon", summary: "LockBit claimed the attack.", status: "done", keyword_score: 0.5 },
    { id: "old-queued", source_id: "news", title: "Social media giants sue California", summary: "", status: "queued", keyword_score: 0.1 },
    { id: "untouched", source_id: "news", title: "Social media giants sue Texas", summary: "", status: "queued", keyword_score: null },
    { id: "ics", source_id: "ics", title: "PLC firmware authentication bypass", summary: "", status: "relevant", keyword_score: 0.2 },
    { id: "cisa-ics", source_id: "cisa", url: "https://www.cisa.gov/news-events/ics-advisories/icsa-26-300-01", title: "Inductive Automation Ignition Software", summary: "", status: "done", keyword_score: 0.2 },
    { id: "cisa-it", source_id: "cisa", url: "https://www.cisa.gov/news-events/alerts/2026/11/05/openbsd", title: "OpenBSD releases security update", summary: "", status: "relevant", keyword_score: 0.2 },
  ];
  const r = await refilterNewsItems(database(earlier, [{ id: "news", category: "E · General threat research", kind: "rss" }, { id: "ics", category: "D · ICS / OT security", kind: "rss" },
    { id: "cisa", category: "Government · CERT", kind: "rss", url: "https://www.cisa.gov/cybersecurity-advisories/all.xml" }]) as unknown as Parameters<typeof refilterNewsItems>[0]);
  expect(r).toEqual({ checked: 5, dropped: 3, kept: 2 });
  expect(earlier.map((e) => [e.id, e.status])).toEqual([["old-ai", "not_relevant"], ["old-port", "done"], ["old-queued", "prefilter_rejected"], ["untouched", "queued"], ["ics", "relevant"], ["cisa-ics", "done"], ["cisa-it", "not_relevant"]]);
});

it("refuses an API key that is not a single token without quoting it", async () => {
  const { apiKey } = await import("./feed.server");
  const before = process.env["OTX_API_KEY"];
  process.env["OTX_API_KEY"] = "abcd1234efgh abcd1234efgh";
  expect(() => apiKey("OTX_API_KEY")).toThrow(/not a single key/);
  try { apiKey("OTX_API_KEY"); } catch (e) { expect((e as Error).message).not.toContain("abcd1234efgh"); }
  process.env["OTX_API_KEY"] = "  abcd-1234_efgh  ";
  expect(apiKey("OTX_API_KEY")).toBe("abcd-1234_efgh");
  if (before === undefined) delete process.env["OTX_API_KEY"]; else process.env["OTX_API_KEY"] = before;
});

it("reads the whole entries of a feed that was cut at the size limit", async () => {
  const { parseFeed, feedCutShort } = await import("./feed.server");
  const item = (n: number) => `<item><title>Bulletin ${n}</title><link>https://example.org/${n}</link><description>Week ${n}</description><pubDate>Mon, 0${n} Nov 2026 08:00:00 GMT</pubDate></item>`;
  const whole = `<?xml version="1.0"?><rss version="2.0"><channel><title>T</title>${item(1)}${item(2)}${item(3)}</channel></rss>`;
  expect(feedCutShort(whole)).toBe(false);
  const cut = whole.slice(0, whole.indexOf("Bulletin 3") + 5);
  expect(feedCutShort(cut)).toBe(true);
  expect(parseFeed(cut, "summary").map((r) => r.title)).toEqual(["Bulletin 1", "Bulletin 2"]);
});

it("leaves items untouched when screening would take the reserved analysis time", async () => {
  const items = [{ id: "x", title: "Maritime GPS jamming", status: "queued", keyword_score: null }];
  completion.mockClear();
  await triage(database(items, []) as never, { threshold: 0.5 } as never, 10, Date.now() - 1);
  expect(items[0]).toMatchObject({ status: "queued", keyword_score: null });
  expect(completion).not.toHaveBeenCalled();
});
