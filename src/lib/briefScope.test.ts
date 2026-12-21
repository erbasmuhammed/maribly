import {it,expect} from "vitest";
import {inWindow,changes,mentionsVersion,topCount} from "./briefScope";
import type {FeedCard} from "./useFeed";
it("assigns the boundary of adjacent weeks to only one week",()=>{
  const date="2026-01-01",at=Date.parse(date);
  expect(inWindow(date,{from:at-10,to:at})).toBe(false);
  expect(inWindow(date,{from:at,to:at+10})).toBe(true);
  expect(inWindow("invalid",{from:at,to:at+10})).toBe(false);
});
it("requires a complete version token",()=>{
  expect(mentionsVersion("Navigation software v2.1.","2.1")).toBe(true);
  expect(mentionsVersion("2.11, 12.1, 2.1.3, 2.1-beta","2.1")).toBe(false);
  expect(mentionsVersion("v2.1","")).toBe(false);
});
it("only lists additional mentions",()=>{
  const c={direct:[],ttps:[],cves:["A"]} as unknown as FeedCard;
  expect(changes(c,{...c,cves:["A","B","B"]})).toEqual(["B"]);
});
it("does not invent a daily focus when no reports match",()=>{
  expect(topCount([])).toBeUndefined();
  expect(topCount(["B","A","B"])).toEqual(["B",2]);
});