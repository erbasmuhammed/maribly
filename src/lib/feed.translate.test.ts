import { expect, it, vi } from "vitest";
import { translateShown } from "./feed.server";

const completion = vi.hoisted(() => vi.fn());
vi.mock("./llm.server", () => ({
  jsonCompletion: completion,
  triageModel: () => "test-model",
  triageModels: () => ["test-model"],
  shouldTryNextModel: () => false,
  LlmError: class extends Error {},
}));

function database(rows: Record<string, unknown>[], error: { message: string } | null = null) {
  return {
    from() {
      let sel = rows; let patch: Record<string, unknown> | undefined;
      const q = {
        select: () => q, order: () => q, limit: () => q,
        in: (k: string, v: unknown[]) => { sel = sel.filter((r) => v.includes(r[k])); return q; },
        is: (k: string, v: unknown) => { sel = sel.filter((r) => (r[k] ?? null) === v); return q; },
        eq: (k: string, v: unknown) => { sel = sel.filter((r) => r[k] === v); return q; },
        update: (v: Record<string, unknown>) => { patch = v; return q; },
        then: (resolve: (x: unknown) => unknown) => { if (patch) sel.forEach((r) => Object.assign(r, patch)); return Promise.resolve({ data: sel, error }).then(resolve); },
      };
      return q;
    },
  };
}

it("translates only shown items in another language, keeps the original and marks English ones", async () => {
  const rows = [
    { id: "a", status: "done", title: "Cibersegurança no transporte marítimo: o ataque à MSC em abril de 2020", summary: "Este artigo analisa o ataque de malware.", ai_summary: null, lang: null },
    { id: "b", status: "done", title: "Maersk confirms cyber attack on a legacy system", summary: "", ai_summary: "x", lang: null },
    { id: "c", status: "not_relevant", title: "Segurança da navegação e o novo regulamento dos portos", summary: "", ai_summary: null, lang: null },
  ];
  completion.mockResolvedValueOnce(JSON.stringify({ items: [{ id: "a", title_en: "Maritime cybersecurity: the attack on MSC in April 2020", summary_en: "This paper analyses the malware attack." }] }));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const r = await translateShown(database(rows) as any);
  expect(r).toMatchObject({ translated: 1 });
  expect(rows[0]).toMatchObject({ title: "Cibersegurança no transporte marítimo: o ataque à MSC em abril de 2020", lang: "pt", title_en: "Maritime cybersecurity: the attack on MSC in April 2020", summary_en: "This paper analyses the malware attack." });
  expect(rows[1]).toMatchObject({ lang: "en" });
  expect(rows[1]).not.toHaveProperty("title_en");
  expect(rows[2]!.lang).toBeNull(); // not shown, not translated
  expect(completion).toHaveBeenCalledTimes(1);
  expect(completion.mock.calls[0]![0].prompt).toContain("Cibersegurança");
  expect(completion.mock.calls[0]![0].prompt).not.toContain("Maersk");
});

it("does nothing before the migration is applied", async () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const r = await translateShown(database([], { message: 'column feed_items.lang does not exist' }) as any);
  expect(r.note).toMatch(/migration 20261123000000_english_titles/);
});

it("defers translation near the hard stop and caps model time at the remaining budget", async () => {
  const rows = [{ id: "a", status: "done", title: "Cibersegurança no transporte marítimo: o ataque à MSC em abril de 2020", summary: "Este artigo analisa o ataque de malware.", lang: null }];
  completion.mockClear();
  const result = await translateShown(database(rows) as never, 20, Date.now() + 1000);
  expect(result.note).toMatch(/deferred/);
  expect(completion).not.toHaveBeenCalled();
  completion.mockResolvedValueOnce('{"items":[]}');
  await translateShown(database(rows) as never, 20, Date.now() + 25_000);
  expect(completion.mock.calls[0]![0].timeoutMs).toBeLessThanOrEqual(25_000);
});
