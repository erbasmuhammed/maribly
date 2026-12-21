import {it,expect} from "vitest";
import {incidentPeriod} from "./incidentPeriod";
it("separates adjacent windows, future and missing dates",()=>{
 const end=Date.parse("2026-03-31");
 const list=["2026-03-31","2026-03-01","2026-02-28","2026-04-02","invalid"].map(date=>({date}));
 const period=incidentPeriod(list,end,30,12);
 expect(period.now).toEqual(list.slice(0,2));
 expect(period.previous).toEqual([list[2]]);
 expect(period.bins.reduce((a,b)=>a+b,0)).toEqual(2);
 expect(incidentPeriod(list,end,30,0).now).toHaveLength(0);
 expect(incidentPeriod(list,end,30,6).now).toEqual([list[1]]);
});