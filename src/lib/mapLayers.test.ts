import { describe,expect,it } from "vitest";
import { finnishSnapshot } from "./aisSnapshot";
import { seaAreasOf } from "./gnssMap";
import { mapNews } from "./mapNews";
import type { FeedCard } from "./useFeed";

const now=Date.parse("2026-12-20T14:00:00Z");
const report=(time:number,id:number,lon=24.754,lat=59.456)=>({mmsi:id,geometry:{type:"Point",coordinates:[lon,lat]},properties:{timestampExternal:time,cog:74.7,sog:14.55}});
const sample=(...features:unknown[])=>finnishSnapshot({type:"FeatureCollection",features},now);
describe("Regional AIS",()=>{
  it("orders by provider time and only keeps rounded latest anonymous positions",()=>{
    const result=sample(report(now,231012345),report(now-1000,231012345,18,59));
    expect(result?.vessels).toEqual([{lat:59.46,lon:24.75,cog:75,sog:14.6}]);
    expect(result?.at).toBe(new Date(now).toISOString());
    expect(JSON.stringify(result)).not.toContain("231012345");
  });
  it("rejects stale, invalid, future and out-of-bounds positions",()=>{
    expect(sample(null,{},report(now+65000,1),report(now-901000,2),report(now,3,155),report(now,0))).toBeNull();
    expect(finnishSnapshot({},now)).toBeNull();
  });
});
describe("Map reading layers",()=>{
  it("recognises ports and straits without assigning an unnamed event",()=>{
    expect(seaAreasOf("GNSS interference in Kattegat and Skagerrak")).toEqual(["baltic","north-sea"]);
    expect(seaAreasOf("Alert at Paldiski")).toEqual(["gulf-of-finland"]);
    expect(seaAreasOf("An unnamed ship operator reported an incident")).toEqual([]);
  });
  it("includes relevant screened coverage and excludes papers, unverified claims and rejected items",()=>{
    const card=(id:string,kind:string,status:string)=>({source:{kind,name:"Example"},item:{id,title:"Baltic Sea shipping cybersecurity warning",summary:"Vessels report GNSS jamming",url:"https://example.org/"+id,triage_criterion:"maritime",screenedForReader:true,status},date:new Date(now).toISOString(),priority:1} as unknown as FeedCard);
    expect(mapNews([card("1","rss","relevant"),card("2","arxiv","done"),card("3","ransomware_live","done"),card("4","rss","not_relevant")]).map(x=>x.id)).toEqual(["1"]);
  });
});
