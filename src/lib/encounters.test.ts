import {describe,it,expect} from "vitest";
import {settings,plotFrame,trialFor,trace,sample,type Encounter} from "./encounters";
describe("illustrative encounter comparisons",()=>{
  for(const layout of Object.keys(settings) as Encounter[])it(layout,()=>{
    const d=trialFor(layout);
    const a=trace(d,0),b=trace(d,1),c=trace(d,2);
    expect(a.incident).toBe("");expect(c.incident).toBe("");
    if (b.incident==="Grounding") {
      expect(b.path.at(-1)!.own.y).toBeLessThanOrEqual(b.path.at(-1)!.boundary!);
      expect(b.stop).toBeLessThan(d.duration);
    } else expect(b.min).toBeLessThan(c.min);
    expect(sample(d,0,1).own).toEqual(sample(d,0,0).own);
    expect(sample(d,200,1).own).toEqual(sample(d,200,2).own);
    expect(trace(d,2)).toEqual(c);
    expect(Number.isFinite(sample(d,d.duration,0).cpa)).toBe(true);
    if(layout==="close")expect(b.min).toBeCloseTo(105);
    else expect(b.incident).toBeTruthy();
  });
  it("keeps all traffic within the plot and reference targets off land",()=>{
    for(const layout of Object.keys(settings) as Encounter[]){
      for(const speed of [6,12,22]) for(const duration of [300,600,840,1200]){
        const d={...trialFor(layout,duration),speed};
        const {x,y}=plotFrame(d);
        for(const run of [0,1,2] as const){
          const visible=trace(d,run).path.every(s=>
            (s.boundary===undefined||s.other.y>s.boundary) &&
            [s.own,s.other,s.third].every(p=>!p||(
              x(p.x)>=16 && x(p.x)<=306 && y(p.y)>=33 && y(p.y)<=175
            )));
          expect(visible).toBe(true);
        }
      }
    }
  });
  it("distinguishes instantaneous CPA from future manoeuvres",()=>{
    const d=trialFor("head");
    expect(sample(d,0,1).cpa).toBeCloseTo(700);
    expect(sample(d,0,1).tcpa).toBeCloseTo(504);
    expect(trace(d,1).min).toBeCloseTo(0);
    expect(sample(d,600,0).tcpa).toBeNull();
  });
});
