import { describe, expect, it, vi } from "vitest";
import { memoBySnapshot } from "./memo";
import { groupByArea } from "./gnssMap";
import { readerRows } from "./data";
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

describe("reader paging", () => {
  it.each([0,5,999,1000,1001,1999,2000,3100])("keeps all %i rows in order", async size => {
    const rows = Array.from({length:size}, (_,i) => i);
    const result = await readerRows<number>(async (a,b) => ({data:rows.slice(a,b+1),error:null}));
    expect(result).toEqual(rows);
  });
  it("does not block a short archive on an unused speculative request", async () => {
    const rows = await readerRows<number>(start => start === 0
      ? Promise.resolve({data:[1],error:null})
      : new Promise<never>(()=>{}));
    expect(rows).toEqual([1]);
  });
  it("propagates rejected requests for required ranges",async()=>{
    await expect(readerRows(async start=>{
      if(start)throw new Error("offline");
      return {data:Array(1000).fill(1),error:null};
    })).rejects.toThrow("offline");
  });
  it("reports a failed second page when the first is full", async () => {
    await expect(readerRows(async start => start === 0
      ? {data:Array.from({length:1000},(_,i)=>i),error:null}
      : {data:null,error:{message:"unavailable"}})).rejects.toThrow("unavailable");
  });
});

describe("feed snapshots", () => {
  it("reuses results on back navigation and rebuilds on new data", () => {
    const build = vi.fn((rows: number[]) => rows.slice().reverse());
    const select = memoBySnapshot(build);
    const feed = [1, 2];
    const original = select(feed);
    select([3]);
    expect(select(feed)).toBe(original);
    expect(select([...feed, 4])).toEqual([4, 2, 1]);
    expect(build).toHaveBeenCalledTimes(3);
  });

  it("rechecks place names after text changes and applies the current date window", () => {
    const report = { id: "1", title: "Test", text: "Baltic Sea", date: "2026-03-01" };
    expect(groupByArea([report], 0).areas.length).toBeGreaterThan(0);
    expect(groupByArea([report], Date.parse("2026-04-01")).total).toBe(0);
    report.text = "";
    expect(groupByArea([report], 0).unlocated).toEqual([report]);
  });
});
