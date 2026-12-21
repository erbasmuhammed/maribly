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
