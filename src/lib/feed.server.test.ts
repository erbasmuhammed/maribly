import { expect, it, vi } from "vitest";
import { ensureReportFeedItem, extractionsLeftToday, pausedReason, processItem } from "./feed.server";
vi.mock("./extract.server", () => ({ extractReport:vi.fn(), extractionModelLabel: () => "test-model", extractionPromptTag: async () => "extract-v4#test" }));
it("completes an existing failed Feed item when analysis succeeds on its report page, without replacing its source or triage", async () => {
  const existing = { source_id:"real-source", relevance:0.7, triage_model:"original-model", status:"failed", error:"timeout" };
  const update = vi.fn((patch) => { Object.assign(existing,patch); return { eq: async () => ({ error:null }) }; });
  const insert = vi.fn();
  const sb = { from: vi.fn(() => ({ select: () => ({ eq: () => ({ limit: async () => ({ data:[{id:"item"}] }) }) }), update, insert })) };
  await ensureReportFeedItem(sb as unknown as Parameters<typeof ensureReportFeedItem>[0], "report");
  expect(existing).toMatchObject({ source_id:"real-source", relevance:0.7, triage_model:"original-model", status:"done", error:null, integrated_trigger:"manual", extraction_model:"test-model" });
  expect(insert).not.toHaveBeenCalled();
});

type FakeDb = Parameters<typeof extractionsLeftToday>[0];
function budgetDb(usage: number, failed = "") {
  return { from: (table: string) => ({
    select: () => ({ eq: (_:string,key:string) => ({
      maybeSingle: async () => {
        if (key===failed || table===failed) return {data:null,error:new Error("offline")};
        if(table==="feed_ai_usage")return {data:{extractions:usage}};
        return key==="feed_settings" ? {data:{value:{daily_cap:80}}} : {data:null};
      }
    }) })
  }) } as unknown as FakeDb;
}
it("does not spend a catch-up slot without a verified limit, usage and pause state",async()=>{
  expect(await extractionsLeftToday(budgetDb(79))).toBe(1);
  expect(await extractionsLeftToday(budgetDb(81))).toBe(0);
  expect(await extractionsLeftToday(budgetDb(0,"feed_ai_usage"))).toBe(0);
  await expect(extractionsLeftToday(budgetDb(0,"feed_settings"))).rejects.toThrow("limits");
  expect(await pausedReason(budgetDb(0,"feed_pause"))).toBeTruthy();
  expect(await pausedReason(budgetDb(0))).toBeNull();
});
it("a second worker cannot extract an item that has already left the queue",async()=>{
  const claim=vi.fn(async()=>({data:null,error:null}));
  const query={eq:()=>query,select:()=>query,update:()=>query,
    single:async()=>({data:{status:"relevant",attempts:0}}),maybeSingle:claim};
  const sb={from:()=>query} as unknown as FakeDb;
  expect(await processItem(sb,"example","schedule")).toMatchObject({ok:false});
  expect(claim).toHaveBeenCalledOnce();
  expect((await import("./extract.server")).extractReport).not.toHaveBeenCalled();
});

type Row = Record<string, unknown>;
// Apply filters before writes, including the claim timestamp and status guards.
function itemDatabase(failure: "link" | "done" | "no-row" | "usage" | "none") {
  const item: Row = { id: "item", status: "relevant", title: "Test", attempts: 0, report_id: null };
  const reports: Row[] = [];
  const usage: Row = {};
  const pause: Row = {};
  const db = {
    from(table: string) {
      let row: Row | undefined = table === "feed_items" ? item : undefined;
      let patch: Row | undefined;
      const query = {
        select: () => query,
        eq: (k: string, v: unknown) => { if (row && row[k] !== v) row = undefined; return query; },
        insert: (value: Row) => { row = { ...value, id: "report" }; reports.push(row); return query; },
        update: (value: Row) => { patch = value; return query; },
        upsert: async (value: Row) => {
          if (table === "feed_ai_usage" && failure === "usage") return { error: { message: "offline" } };
          Object.assign(table === "feed_ai_usage" ? usage : pause, value);
          return { error: null };
        },
        single: async () => ({ data: row ? { ...row } : null, error: null }),
        maybeSingle: async () => {
          if (failure === "link" && patch?.["report_id"] && !patch["status"] || failure === "done" && patch?.["status"] === "done")
            return { data: null, error: { message: "write failed" } };
          if (failure === "no-row" && patch?.["status"] === "done") return { data: null, error: null };
          if (patch && row) Object.assign(row, patch);
          return { data: row ?? null, error: null };
        },
      };
      return query;
    },
  } as unknown as FakeDb;
  return { db, item, reports, usage, pause };
}

it("does not call the model or use a slot if the report link fails", async () => {
  const { db, item, usage } = itemDatabase("link");
  const extract = vi.mocked((await import("./extract.server")).extractReport).mockClear();
  expect(await processItem(db, "item")).toMatchObject({ ok: false, error: "write failed" });
  expect(extract).not.toHaveBeenCalled();
  expect(item).toMatchObject({ status: "failed", report_id: "report" });
  expect(usage).toEqual({});
});

it.each(["no-row", "done"] as const)("handles a failed completion (%s) and retries without another extraction", async (failure) => {
  const { db, item, reports, usage } = itemDatabase(failure);
  const extract = vi.mocked((await import("./extract.server")).extractReport).mockReset();
  extract.mockResolvedValue({ model: "model", promptTag: "template" } as never);
  expect(await processItem(db, "item", "schedule")).toMatchObject({ ok: false });
  expect(item).toMatchObject({ status: "failed", report_id: "report", integrated_at: null });
  expect(usage).toEqual({});
  const retry = itemDatabase("none");
  Object.assign(retry.item, item, { status: "relevant" });
  expect(await processItem(retry.db, "item", "schedule")).toEqual({ ok: true });
  expect(retry.item).toMatchObject({ status: "done", report_id: "report", prompt_version: "template" });
  expect(retry.usage["extractions"]).toBe(1);
  expect(reports.length + retry.reports.length).toBe(1);
  expect(extract).toHaveBeenCalledOnce();
});

it("stops further work on a failed usage write without discarding the integrated result", async () => {
  const { db, item, pause } = itemDatabase("usage");
  vi.mocked((await import("./extract.server")).extractReport).mockResolvedValue({ model: "model", promptTag: "template" } as never);
  expect(await processItem(db, "item")).toMatchObject({ ok: false, transient: true });
  expect(item["status"]).toBe("done");
  expect(pause["key"]).toBe("feed_pause");
});
