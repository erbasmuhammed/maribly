import { describe,it,expect } from "vitest";
import { groupStories } from "./stories";
import { isNonEventHeadline } from "./incidentMap";
import { sameSectorTrend, navigationStory } from "./readerSignals";
import { articleUrgency } from "./shipImpact";

const a={title:"GPS spoofing hits more than half of monitored vessels in 2026"};
const b={title:"Maritime study: GPS spoofing affected 53% of monitored vessels in 2026"};
describe("reader context",()=>{
  it("keeps sector statistics out of individual incidents",()=>{
    expect(isNonEventHeadline(a.title)).toBe(true);
    expect(articleUrgency(a,"observed_attack",null).level).toBe("watch");
    expect(isNonEventHeadline("Port terminal loses 50% of capacity after ransomware attack")).toBe(false);
  });
  it("merges matching fleet reports across publishers in a short time window",()=>{
    const docs=[a,b,b].map((x,i)=>({...x,id:String(i),source:String(i),summary:"",eligible:true,date:i===2?"2026-12-24":"2026-12-14"}));
    expect(groupStories(docs,d=>d).map(g=>g.items.length)).toEqual([2,1]);
  });
  it("keeps contradictory dates and percentages apart",()=>{
    expect(sameSectorTrend(a,{title:b.title.replace("2026","2025")})).toBe(false);
    expect(sameSectorTrend(a,{title:b.title.replace("53%","78%")})).toBe(false);
    expect(sameSectorTrend({...a,summary:"55% of tracked ships"},b)).toBe(false);
  });
  it("recognises the same growth number across port and shipping headlines",()=>{
    const growth={title:"Ransomware attacks on ports and shipyards surge 224%"};
    expect(sameSectorTrend(growth,{title:"Ransomware targeting shipping, ports and shipyards up 224%"})).toBe(true);
    expect(sameSectorTrend(growth,{title:"Ransomware targeting shipping, ports and shipyards up 222%"})).toBe(false);
  });
  it("accepts a single matching year from the summary of a port trend",()=>{
    const full={title:"Ransomware attacks on ports and shipyards surge 224% in 2026"};
    const short={title:"Ransomware targeting shipping, ports and shipyards up 224%"};
    expect(sameSectorTrend(full,{...short,summary:"2026 report"})).toBe(true);
    expect(sameSectorTrend(full,{...short,summary:"2027 report based on incident data from 2026"})).toBe(true);
    for(const summary of ["","2025 report","2025 vs 2026"]) expect(sameSectorTrend({...short,summary},full)).toBe(false);
  });
  it("matches navigation terms as whole words",()=>{
    expect(navigationStory({title:"Port liaison"})).toBe(false);
    expect(navigationStory({title:"Report",summary:"AIS interference"})).toBe(true);
  });
});