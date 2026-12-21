import {describe,it,expect} from "vitest";
import {readWatch,terms,emptyWatch,arrival} from "./watch";
import type {FeedCard} from "./useFeed";
describe("private watch filters",()=>{
  it("recovers from invalid settings",()=>{
    expect(readWatch("{")).toEqual(emptyWatch);
    expect(readWatch('{"parts":[null,5,"radar"],"notify":"yes"}')).toEqual({...emptyWatch,parts:["radar"]});
  });
  it("normalises keywords and ignores empty terms",()=>{
    expect(terms("GPS, ,gps, AIS ,a")).toEqual(["gps","ais"]);
  });
  it("uses integration time when older reports arrive late",()=>{
    const c={item:{fetched_at:"2026-01-02",integrated_at:"2026-01-05"}} as FeedCard;
    expect(arrival(c)).toBe(Date.parse("2026-01-05"));
  });
});